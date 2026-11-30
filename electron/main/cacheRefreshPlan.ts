// Decisions of the local library copy's refresh (metadataCache.ts), kept pure so
// they can be tested.
//
// A full refresh walks the liked songs, fetches every one of them again by id
// (the list itself has no artwork) and walks every playlist: about 1,000
// requests for a large library. It used to run at every start. Every copy of
// Waves shares one TIDAL developer app, so the copy now refreshes only what
// changed, and does the full walk once a week or when the user asks.

export type CacheRefreshTrigger = "startup" | "manual";
export type CacheRefreshMode = "skip" | "incremental" | "full";

// A start this soon after the last refresh does not ask TIDAL at all: changes
// made from this app are already mirrored, and changes from other apps can
// wait (the Settings button refreshes now).
export const STARTUP_REFRESH_MIN_AGE_MS = 12 * 60 * 60 * 1000;
// The incremental refresh does not notice a liked song removed deep in the
// list from another app, nor a changed artwork; the weekly walk does.
export const FULL_REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface CacheRefreshState {
  trigger: CacheRefreshTrigger;
  now: number;
  lastRefreshAt: string | null;
  lastFullRefreshAt: string | null;
  // Whether the liked songs were ever copied (an empty copy needs the full walk).
  hasLikedCopy: boolean;
}

function ageMilliseconds(now: number, isoDate: string | null): number {
  const time = isoDate ? Date.parse(isoDate) : Number.NaN;
  return Number.isFinite(time) ? now - time : Number.POSITIVE_INFINITY;
}

export function chooseCacheRefreshMode(state: CacheRefreshState): CacheRefreshMode {
  if (state.trigger === "manual" || !state.hasLikedCopy) return "full";
  if (ageMilliseconds(state.now, state.lastFullRefreshAt) >= FULL_REFRESH_MAX_AGE_MS) return "full";
  if (ageMilliseconds(state.now, state.lastRefreshAt) < STARTUP_REFRESH_MIN_AGE_MS) return "skip";
  return "incremental";
}

export interface RemotePlaylist {
  id: string;
  lastModifiedAt: string | null;
}

// The playlists whose tracks have to be walked again: new ones, and those TIDAL
// reports as modified since they were copied. A playlist without a
// modification date can not be compared and is always walked.
export function playlistsNeedingWalk(
  remotePlaylists: RemotePlaylist[],
  storedModifiedAt: Map<string, string | null>,
): string[] {
  return remotePlaylists
    .filter((playlist) => {
      if (!storedModifiedAt.has(playlist.id)) return true;
      const stored = storedModifiedAt.get(playlist.id) ?? null;
      return playlist.lastModifiedAt === null || stored === null || stored !== playlist.lastModifiedAt;
    })
    .map((playlist) => playlist.id);
}

// How many ids in a row must match the stored list before the rest of the walk
// is trusted to be unchanged.
export const LIKED_OVERLAP = 5;

// The liked songs come newest first. When the first pages of TIDAL's list
// (`remoteHead`) reach `overlap` ids in a row that also follow each other in
// the stored list, the rest of the stored list is assumed unchanged: the
// result is the new head followed by the stored tail. Null means the head does
// not reach the stored list yet and the next page is needed.
export function mergeLikedHead(
  remoteHead: string[],
  storedIds: string[],
  overlap: number = LIKED_OVERLAP,
): string[] | null {
  const storedPosition = new Map<string, number>();
  storedIds.forEach((id, position) => {
    if (!storedPosition.has(id)) storedPosition.set(id, position);
  });
  for (let headIndex = 0; headIndex + overlap <= remoteHead.length; headIndex++) {
    const start = storedPosition.get(remoteHead[headIndex]);
    if (start === undefined) continue;
    let matches = true;
    for (let offset = 1; offset < overlap; offset++) {
      if (storedIds[start + offset] !== remoteHead[headIndex + offset]) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;
    const newHead = remoteHead.slice(0, headIndex);
    const inHead = new Set(newHead);
    // A song liked again moves to the top; its old place disappears.
    return [...newHead, ...storedIds.slice(start).filter((id) => !inHead.has(id))];
  }
  return null;
}
