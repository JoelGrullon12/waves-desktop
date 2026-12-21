import { describe, expect, it } from "vitest";
import {
  formatTrackSort,
  isOriginalOrder,
  LIKED_DEFAULT_SORT,
  parseTrackSort,
  PLAYLIST_DEFAULT_SORT,
  sortAfterHeaderClick,
  sortedColumn,
  sortTracks,
  type TrackSort,
  visibleTrackSort,
} from "@/lib/trackSort";
import type { Track } from "@/types/track";

function track(id: string, title: string, artist: string, album: string, duration: number): Track {
  return {
    id,
    title,
    duration,
    artists: [{ id: `artist-${artist}`, name: artist }],
    album: { id: `album-${album}`, title: album, cover: null },
    isPlayable: true,
  };
}

const TRACKS = [
  track("1", "beta", "Zed", "Mid", 200),
  track("2", "Alpha", "anna", "Zoo", 100),
  track("3", "Gamma", "Bob", "Art", 300),
];
const ids = (tracks: Track[]) => tracks.map((item) => item.id);

describe("sortTracks", () => {
  it("keeps or reverses TIDAL's order", () => {
    expect(ids(sortTracks(TRACKS, PLAYLIST_DEFAULT_SORT))).toEqual(["1", "2", "3"]);
    expect(ids(sortTracks(TRACKS, { key: "order", descending: true }))).toEqual(["3", "2", "1"]);
    expect(ids(sortTracks(TRACKS, LIKED_DEFAULT_SORT))).toEqual(["1", "2", "3"]);
    expect(ids(sortTracks(TRACKS, { key: "added", descending: false }))).toEqual(["3", "2", "1"]);
  });

  it("sorts text without caring about case", () => {
    expect(ids(sortTracks(TRACKS, { key: "title", descending: false }))).toEqual(["2", "1", "3"]);
    expect(ids(sortTracks(TRACKS, { key: "artist", descending: false }))).toEqual(["2", "3", "1"]);
    expect(ids(sortTracks(TRACKS, { key: "album", descending: true }))).toEqual(["2", "1", "3"]);
  });

  it("sorts by duration and by plays, unplayed counting 0 and ties keeping order", () => {
    expect(ids(sortTracks(TRACKS, { key: "duration", descending: false }))).toEqual(["2", "1", "3"]);
    const plays = new Map([["3", 5]]);
    expect(ids(sortTracks(TRACKS, { key: "plays", descending: true }, plays))).toEqual(["3", "1", "2"]);
  });

  it("does not change the list it was given", () => {
    const copy = [...TRACKS];
    sortTracks(TRACKS, { key: "title", descending: true });
    expect(TRACKS).toEqual(copy);
  });
});

describe("stored track sort", () => {
  it("round-trips and falls back on anything unknown", () => {
    const sort = { key: "plays" as const, descending: true };
    expect(parseTrackSort(formatTrackSort(sort), PLAYLIST_DEFAULT_SORT)).toEqual(sort);
    expect(parseTrackSort("plays:sideways", PLAYLIST_DEFAULT_SORT)).toBe(PLAYLIST_DEFAULT_SORT);
    expect(parseTrackSort(undefined, LIKED_DEFAULT_SORT)).toBe(LIKED_DEFAULT_SORT);
  });

  it("knows when a list is in TIDAL's order", () => {
    expect(isOriginalOrder(PLAYLIST_DEFAULT_SORT, PLAYLIST_DEFAULT_SORT)).toBe(true);
    expect(isOriginalOrder({ key: "order", descending: true }, PLAYLIST_DEFAULT_SORT)).toBe(false);
  });
});

describe("header clicks", () => {
  const clicks = (column: Parameters<typeof sortAfterHeaderClick>[1], times: number, fallback: TrackSort) => {
    const seen: TrackSort[] = [];
    let sort = fallback;
    for (let i = 0; i < times; i += 1) {
      sort = sortAfterHeaderClick(sort, column, fallback);
      seen.push(sort);
    }
    return seen.map((item) => `${item.key}:${item.descending ? "desc" : "asc"}`);
  };

  it("cycles the title column through title and artist, then back to the list's order", () => {
    expect(clicks("title", 5, PLAYLIST_DEFAULT_SORT)).toEqual([
      "title:asc",
      "title:desc",
      "artist:asc",
      "artist:desc",
      "order:asc",
    ]);
  });

  it("cycles album and duration up, down, off; plays down, up, off", () => {
    expect(clicks("duration", 3, PLAYLIST_DEFAULT_SORT)).toEqual(["duration:asc", "duration:desc", "order:asc"]);
    expect(clicks("plays", 3, LIKED_DEFAULT_SORT)).toEqual(["plays:desc", "plays:asc", "added:desc"]);
  });

  it("flips the list's own order with #", () => {
    expect(clicks("number", 2, LIKED_DEFAULT_SORT)).toEqual(["added:asc", "added:desc"]);
    const fromTitle = sortAfterHeaderClick({ key: "title", descending: false }, "number", PLAYLIST_DEFAULT_SORT);
    expect(fromTitle).toBe(PLAYLIST_DEFAULT_SORT);
  });

  it("tells which column carries the arrow", () => {
    expect(sortedColumn(PLAYLIST_DEFAULT_SORT, PLAYLIST_DEFAULT_SORT)).toBeNull();
    expect(sortedColumn({ key: "artist", descending: true }, PLAYLIST_DEFAULT_SORT)).toEqual({
      column: "title",
      descending: true,
    });
    expect(sortedColumn({ key: "added", descending: false }, LIKED_DEFAULT_SORT)).toEqual({
      column: "number",
      descending: true,
    });
  });
});

describe("visibleTrackSort", () => {
  const byPlays = { key: "plays" as const, descending: true };
  const byTitle = { key: "title" as const, descending: false };

  it("keeps a plays order while the Plays column is shown", () => {
    expect(visibleTrackSort(byPlays, LIKED_DEFAULT_SORT, true)).toEqual(byPlays);
  });

  it("falls back to the list's default order when the Plays column is hidden", () => {
    expect(visibleTrackSort(byPlays, LIKED_DEFAULT_SORT, false)).toEqual(LIKED_DEFAULT_SORT);
  });

  it("leaves other orders alone when the Plays column is hidden", () => {
    expect(visibleTrackSort(byTitle, LIKED_DEFAULT_SORT, false)).toEqual(byTitle);
  });
});
