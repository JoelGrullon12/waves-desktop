import type { MetadataCacheStatus, TrackCollectionMembership } from "../../src/types/player";
import {
  chooseCacheRefreshMode,
  mergeLikedHead,
  playlistsNeedingWalk,
  type CacheRefreshTrigger,
} from "./cacheRefreshPlan";
import {
  getLikedTrackIdsPage,
  getLikedTracksPage,
  getPlaylistTracksPage,
  getTracksByIds,
  getUserPlaylists,
  setLibraryHooks,
  type LibraryChange,
} from "./catalog";
import { getDatabase } from "./database";
import {
  LIKED_COLLECTION_ID,
  MetadataCacheRepository,
  type CachedSearchResult,
} from "./metadataCacheRepository";
import type { PreferencesFile } from "./preferencesFile";
import { getPreferences } from "./preferencesRepository";
import { handleTrusted } from "./secureIpc";
import { onAccountReset, runAsBackground, sleep } from "./tidalApiClient";
import type { Track } from "./tidalParsers";
import { requireBoolean, requireResourceIdList, requireSearchQuery } from "./validation";

// Keeps the local copy of the library (see metadataCacheRepository.ts) in step
// with TIDAL, and mirrors every change the app itself makes.
//
// At start it refreshes only what changed (new liked songs, modified
// playlists) and not at all if the last refresh is recent; the full walk runs
// once a week or from the Settings button (see cacheRefreshPlan.ts). The work
// runs in the background lane of the request limiter, behind whatever the user
// is looking at.
//
// It is off until the user turns it on in Settings.

export const CACHE_STATUS_CHANNEL = "cache:status";

const ENABLED_PREFERENCE_KEY = "cache.enabled";
// Pause between playlists, on top of the pacing of each page request.
const PLAYLIST_PACING_MS = 300;
const MAX_SEARCH_RESULTS = 300;
const LAST_REFRESH_STATE = "last-refresh-at";
const LAST_FULL_REFRESH_STATE = "last-full-refresh-at";

type StatusListener = (status: MetadataCacheStatus) => void;

export class MetadataCache {
  private readonly repository: MetadataCacheRepository;
  private readonly preferences: PreferencesFile;
  private readonly listeners = new Set<StatusListener>();
  private isRefreshing = false;
  private progress: string | null = null;
  private lastError: string | null = null;

  constructor() {
    this.repository = new MetadataCacheRepository(getDatabase());
    this.preferences = getPreferences();
  }

  onStatus(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  isEnabled(): boolean {
    return this.preferences.get(ENABLED_PREFERENCE_KEY) === "true";
  }

  status(): MetadataCacheStatus {
    return {
      isEnabled: this.isEnabled(),
      isRefreshing: this.isRefreshing,
      progress: this.progress,
      error: this.lastError,
      ...this.repository.summary(),
    };
  }

  setEnabled(isEnabled: boolean): MetadataCacheStatus {
    this.preferences.set(ENABLED_PREFERENCE_KEY, isEnabled ? "true" : "false");
    // Turning it off also empties it, so nothing stale is shown if it is
    // turned on again much later.
    if (!isEnabled) this.repository.clear();
    this.publish();
    if (isEnabled) void this.refresh("manual");
    return this.status();
  }

  // Brings the copy up to date. "manual" (the Settings button, turning the
  // copy on) walks everything; "startup" only what changed, if anything. Safe
  // to call while one is already running (the call is ignored).
  async refresh(trigger: CacheRefreshTrigger = "startup"): Promise<void> {
    if (this.isRefreshing || !this.isEnabled()) return;
    const mode = chooseCacheRefreshMode({
      trigger,
      now: Date.now(),
      lastRefreshAt: this.repository.state(LAST_REFRESH_STATE),
      lastFullRefreshAt: this.repository.state(LAST_FULL_REFRESH_STATE),
      hasLikedCopy: this.repository.collectionTrackIds(LIKED_COLLECTION_ID) !== null,
    });
    if (mode === "skip") {
      console.info("metadata-cache: refreshed recently, nothing asked to TIDAL");
      return;
    }
    this.isRefreshing = true;
    this.lastError = null;
    try {
      await runAsBackground(() => (mode === "full" ? this.refreshEverything() : this.refreshChanges()));
      const finishedAt = new Date().toISOString();
      this.repository.setState(LAST_REFRESH_STATE, finishedAt);
      if (mode === "full") this.repository.setState(LAST_FULL_REFRESH_STATE, finishedAt);
      console.info(`metadata-cache: ${mode} refresh done`);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      console.error(`metadata-cache: refresh failed: ${this.lastError}`);
    } finally {
      this.isRefreshing = false;
      this.progress = null;
      this.publish();
    }
  }

  private async refreshEverything(): Promise<void> {
    this.report("Liked songs");
    this.repository.replaceCollection(LIKED_COLLECTION_ID, "liked", "Liked songs", await this.fetchLikedTracks());

    const playlists = await getUserPlaylists();
    for (const [index, playlist] of playlists.entries()) {
      if (!this.isEnabled()) return;
      this.report(`Playlist ${index + 1} of ${playlists.length}: ${playlist.title}`);
      await sleep(PLAYLIST_PACING_MS);
      this.repository.replaceCollection(
        playlist.id,
        "playlist",
        playlist.title,
        await this.fetchPlaylistTracks(playlist.id),
        playlist.lastModifiedAt,
      );
    }
    this.repository.keepOnlyCollections([LIKED_COLLECTION_ID, ...playlists.map((playlist) => playlist.id)]);
  }

  // New liked songs and modified playlists only. Songs unliked deep in the
  // list from another app wait for the weekly full walk.
  private async refreshChanges(): Promise<void> {
    this.report("Liked songs");
    await this.refreshLikedHead();

    const playlists = await getUserPlaylists();
    const changed = new Set(playlistsNeedingWalk(playlists, this.repository.playlistModificationDates()));
    let walked = 0;
    for (const playlist of playlists) {
      if (!this.isEnabled()) return;
      if (!changed.has(playlist.id)) {
        this.repository.markUnchanged(playlist.id, playlist.title);
        continue;
      }
      walked += 1;
      this.report(`Changed playlist ${walked} of ${changed.size}: ${playlist.title}`);
      await sleep(PLAYLIST_PACING_MS);
      this.repository.replaceCollection(
        playlist.id,
        "playlist",
        playlist.title,
        await this.fetchPlaylistTracks(playlist.id),
        playlist.lastModifiedAt,
      );
    }
    this.repository.keepOnlyCollections([LIKED_COLLECTION_ID, ...playlists.map((playlist) => playlist.id)]);
  }

  // Walks the newest liked songs until they line up with the stored list
  // (usually one page), then fetches only the songs not copied yet.
  private async refreshLikedHead(): Promise<void> {
    const storedIds = this.repository.collectionTrackIds(LIKED_COLLECTION_ID) ?? [];
    const remoteHead: string[] = [];
    let likedIds: string[] | null = null;
    let cursor: string | null = null;
    do {
      const page = await getLikedTrackIdsPage(cursor);
      remoteHead.push(...page.ids);
      cursor = page.nextCursor;
      likedIds = cursor ? mergeLikedHead(remoteHead, storedIds) : remoteHead;
    } while (likedIds === null);

    const known = this.repository.tracksByIds(likedIds);
    const missingIds = likedIds.filter((trackId) => !known.has(trackId));
    if (missingIds.length > 0) {
      this.report(`Liked songs (${missingIds.length} new)`);
      for (const track of await getTracksByIds(missingIds)) known.set(track.id, track);
    }
    // A song TIDAL no longer returns by id stays out until the next full walk,
    // which falls back to the list's own reduced data.
    const tracks = likedIds.flatMap((trackId) => known.get(trackId) ?? []);
    this.repository.replaceCollection(LIKED_COLLECTION_ID, "liked", "Liked songs", tracks);
  }

  // The whole list when it is cached and the cache is on; null sends the
  // caller to TIDAL.
  cachedTracks(collectionId: string): Track[] | null {
    if (!this.isEnabled()) return null;
    return this.repository.collectionTracks(collectionId);
  }

  forgetAccount(): void {
    this.repository.clear();
    this.publish();
  }

  // Ids of the copied liked songs, or null when the copy is off or empty.
  cachedTrackIds(collectionId: string): string[] | null {
    if (!this.isEnabled()) return null;
    return this.repository.collectionTrackIds(collectionId);
  }

  // Copied tracks among `trackIds` (empty when the copy is off).
  knownTracks(trackIds: string[]): Map<string, Track> {
    if (!this.isEnabled()) return new Map();
    return this.repository.tracksByIds(trackIds);
  }

  search(query: string): CachedSearchResult[] {
    return this.repository.search(query, MAX_SEARCH_RESULTS);
  }

  playlistItemIds(playlistId: string, trackIds: string[]): Map<string, string[]> | null {
    return this.repository.playlistItemIds(playlistId, trackIds);
  }

  memberships(trackIds: string[]): Record<string, TrackCollectionMembership> {
    const playlists = this.repository.playlistsContaining(trackIds);
    return Object.fromEntries(
      trackIds.map((trackId) => [trackId, { playlists: playlists.get(trackId) ?? [] }]),
    );
  }

  // The app changed the library on TIDAL; mirror it so the copy stays right
  // without a full refresh.
  async applyChange(change: LibraryChange): Promise<void> {
    if (!this.isEnabled()) return;
    try {
      if (change.type === "likes-removed") {
        this.repository.removeTracks(LIKED_COLLECTION_ID, change.trackIds);
      } else if (change.type === "playlist-deleted") {
        this.repository.removeCollection(change.playlistId);
      } else if (change.type === "playlist-renamed") {
        this.repository.renameCollection(change.playlistId, change.title);
      } else if (change.type === "playlist-created") {
        this.repository.replaceCollection(change.playlistId, "playlist", change.title, []);
      } else if (change.type === "playlist-items-removed") {
        if (change.remainingTracks) {
          const title = this.repository.collectionTitle(change.playlistId);
          if (title !== null) {
            this.repository.replaceCollection(change.playlistId, "playlist", title, change.remainingTracks);
          }
        } else {
          this.repository.removePlaylistItems(change.playlistId, change.itemIds);
        }
      } else {
        const tracks = orderLike(change.trackIds, await getTracksByIds(change.trackIds));
        if (change.type === "likes-added") {
          this.repository.addTracks(LIKED_COLLECTION_ID, tracks, "start");
        } else {
          this.repository.addTracks(change.playlistId, tracks, "end");
        }
      }
      this.publish();
    } catch (error) {
      // The next full refresh puts it right.
      console.error(
        `metadata-cache: could not mirror ${change.type}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  // The liked songs come without artwork (see AGENTS.md), so every track is
  // fetched again by id for its full data.
  private async fetchLikedTracks(): Promise<Track[]> {
    const slimTracks: Track[] = [];
    let cursor: string | null = null;
    do {
      const page = await getLikedTracksPage(cursor);
      slimTracks.push(...page.tracks);
      cursor = page.nextCursor;
      this.report(`Liked songs (${slimTracks.length})`);
    } while (cursor);
    const fullTracks = await getTracksByIds(slimTracks.map((track) => track.id));
    const fullById = new Map(fullTracks.map((track) => [track.id, track]));
    return slimTracks.map((track) => fullById.get(track.id) ?? track);
  }

  private async fetchPlaylistTracks(playlistId: string): Promise<Track[]> {
    const tracks: Track[] = [];
    let cursor: string | null = null;
    do {
      const page = await getPlaylistTracksPage(playlistId, cursor);
      tracks.push(...page.tracks);
      cursor = page.nextCursor;
    } while (cursor);
    return tracks;
  }

  private report(progress: string): void {
    this.progress = progress;
    this.publish();
  }

  private publish(): void {
    let status: MetadataCacheStatus;
    try {
      status = this.status();
    } catch (error) {
      // The database was closed under a running refresh (moving the data
      // folder closes it and restarts the app): nothing left to report.
      console.warn(`metadata-cache: status not published: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    for (const listener of this.listeners) listener(status);
  }
}

function orderLike(trackIds: string[], tracks: Track[]): Track[] {
  const byId = new Map(tracks.map((track) => [track.id, track]));
  return trackIds.flatMap((trackId) => byId.get(trackId) ?? []);
}

let metadataCache: MetadataCache | null = null;

export function getMetadataCache(): MetadataCache {
  if (!metadataCache) metadataCache = new MetadataCache();
  return metadataCache;
}

export function registerMetadataCacheHandlers(): void {
  const cache = getMetadataCache();
  // Another account must not open with this one's library.
  onAccountReset(() => cache.forgetAccount());
  setLibraryHooks({
    cachedTracks: (collectionId) => cache.cachedTracks(collectionId),
    cachedTrackIds: (collectionId) => cache.cachedTrackIds(collectionId),
    knownTracks: (trackIds) => cache.knownTracks(trackIds),
    onChange: (change) => void cache.applyChange(change),
    cachedPlaylistItemIds: (playlistId, trackIds) =>
      cache.isEnabled() ? cache.playlistItemIds(playlistId, trackIds) : null,
  });
  handleTrusted("cache:get-status", () => cache.status());
  handleTrusted("cache:set-enabled", (_event, isEnabled) =>
    cache.setEnabled(requireBoolean(isEnabled, "cache switch")),
  );
  handleTrusted("cache:refresh", () => {
    void cache.refresh("manual");
    return cache.status();
  });
  handleTrusted("cache:search", (_event, query) => cache.search(requireSearchQuery(query)));
  handleTrusted("cache:get-memberships", (_event, trackIds) =>
    cache.memberships(requireResourceIdList(trackIds, "track ids")),
  );
}
