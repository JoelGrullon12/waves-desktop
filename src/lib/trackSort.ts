import { compareText, sortedBy } from "@/lib/librarySort";
import type { Track } from "@/types/track";

// Ordering of the tracks of one list (liked songs, a playlist). Each list
// remembers its own choice. "added" (liked songs, which TIDAL returns newest
// first) and "order" (a playlist's own order) keep the list as TIDAL sent it.
export type TrackSortKey = "added" | "order" | "title" | "artist" | "album" | "duration" | "plays";

export interface TrackSort {
  key: TrackSortKey;
  descending: boolean;
}

export const LIKED_DEFAULT_SORT: TrackSort = { key: "added", descending: true };
// Playlists, albums and mixes start in their own order.
export const PLAYLIST_DEFAULT_SORT: TrackSort = { key: "order", descending: false };

const TRACK_SORT_KEYS: readonly TrackSortKey[] = ["added", "order", "title", "artist", "album", "duration", "plays"];

// Stored as "<key>:<asc|desc>"; anything else falls back to the list's default.
export function parseTrackSort(raw: string | undefined, fallback: TrackSort): TrackSort {
  const [key, direction] = (raw ?? "").split(":");
  if (!TRACK_SORT_KEYS.includes(key as TrackSortKey) || (direction !== "asc" && direction !== "desc")) {
    return fallback;
  }
  return { key: key as TrackSortKey, descending: direction === "desc" };
}

export function formatTrackSort(sort: TrackSort): string {
  return `${sort.key}:${sort.descending ? "desc" : "asc"}`;
}

// With the Plays column hidden a remembered "plays" order would sort by
// something the user can not see: the list shows its default order instead,
// and the stored choice comes back with the column.
export function visibleTrackSort(sort: TrackSort, fallback: TrackSort, isPlaysColumnShown: boolean): TrackSort {
  return sort.key === "plays" && !isPlaysColumnShown ? fallback : sort;
}

// Whether the list is shown as TIDAL sent it (nothing to sort, no play counts needed).
export function isOriginalOrder(sort: TrackSort, fallback: TrackSort): boolean {
  return sort.key === fallback.key && sort.descending === fallback.descending;
}

function artistNames(track: Track): string {
  return track.artists.map((artist) => artist.name).join(", ");
}

// Sorts a copy; ties keep the order TIDAL sent. Tracks never played count 0.
export function sortTracks(
  tracks: Track[],
  sort: TrackSort,
  playCounts: ReadonlyMap<string, number> = new Map(),
): Track[] {
  switch (sort.key) {
    case "added":
      // TIDAL sends liked songs newest first.
      return sort.descending ? [...tracks] : [...tracks].reverse();
    case "order":
      return sort.descending ? [...tracks].reverse() : [...tracks];
    case "title":
      return sortedBy(tracks, (left, right) => compareText(left.title, right.title), sort.descending);
    case "artist":
      return sortedBy(tracks, (left, right) => compareText(artistNames(left), artistNames(right)), sort.descending);
    case "album":
      return sortedBy(
        tracks,
        (left, right) => compareText(left.album?.title ?? "", right.album?.title ?? ""),
        sort.descending,
      );
    case "duration":
      return sortedBy(tracks, (left, right) => left.duration - right.duration, sort.descending);
    case "plays":
      return sortedBy(
        tracks,
        (left, right) => (playCounts.get(left.id) ?? 0) - (playCounts.get(right.id) ?? 0),
        sort.descending,
      );
  }
}

// Settings key of one list's order. Keys only allow letters, digits and dots,
// so the dashes of a playlist id are dropped.
export function trackSortPreferenceKey(listId: string): string {
  return `trackSort.${listId.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 64);
}

// The columns of a track list header that sort it.
export type TrackColumn = "number" | "title" | "album" | "duration" | "plays";

function isKey(sort: TrackSort, key: TrackSortKey, descending: boolean): boolean {
  return sort.key === key && sort.descending === descending;
}

// What clicking a header does, starting from the current order:
// - "#": the list's own order, then the same reversed, back and forth.
// - Title: title A-Z, Z-A, then artist A-Z, Z-A, then the list's own order.
// - Album, duration: ascending, descending, then the list's own order.
// - Plays: most played first, least played first, then the list's own order.
export function sortAfterHeaderClick(current: TrackSort, column: TrackColumn, fallback: TrackSort): TrackSort {
  switch (column) {
    case "number":
      return isOriginalOrder(current, fallback) ? { key: fallback.key, descending: !fallback.descending } : fallback;
    case "title":
      if (isKey(current, "title", false)) return { key: "title", descending: true };
      if (isKey(current, "title", true)) return { key: "artist", descending: false };
      if (isKey(current, "artist", false)) return { key: "artist", descending: true };
      if (isKey(current, "artist", true)) return fallback;
      return { key: "title", descending: false };
    case "album":
    case "duration":
      if (isKey(current, column, false)) return { key: column, descending: true };
      if (isKey(current, column, true)) return fallback;
      return { key: column, descending: false };
    case "plays":
      if (isKey(current, "plays", true)) return { key: "plays", descending: false };
      if (isKey(current, "plays", false)) return fallback;
      return { key: "plays", descending: true };
  }
}

// The header column that shows the arrow (none while the list is in its own
// order). For "#", reversed shows as descending.
export function sortedColumn(sort: TrackSort, fallback: TrackSort): { column: TrackColumn; descending: boolean } | null {
  if (isOriginalOrder(sort, fallback)) return null;
  switch (sort.key) {
    case "added":
    case "order":
      return { column: "number", descending: true };
    case "title":
    case "artist":
      return { column: "title", descending: sort.descending };
    default:
      return { column: sort.key, descending: sort.descending };
  }
}
