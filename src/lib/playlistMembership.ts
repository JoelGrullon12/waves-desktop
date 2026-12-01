// Which of the chosen tracks a playlist already holds, as far as the app knows:
// the local copy of the library knows every playlist; without it only the
// playlist the tracks were picked from is known to hold them.
export type MembershipState = "all" | "some" | "none" | "unknown";

// Playlist ids per track id; null when the local copy is off.
export type MembershipsByTrack = ReadonlyMap<string, ReadonlySet<string>> | null;

export function membershipState(
  playlistId: string,
  trackIds: readonly string[],
  memberships: MembershipsByTrack,
  fromPlaylistId?: string,
): MembershipState {
  if (playlistId === fromPlaylistId) return "all";
  if (!memberships || trackIds.length === 0) return "unknown";
  const holding = trackIds.filter((trackId) => memberships.get(trackId)?.has(playlistId)).length;
  if (holding === 0) return "none";
  return holding === trackIds.length ? "all" : "some";
}

// The tracks to send to a playlist: the ones it does not hold yet, so adding a
// selection never duplicates a track (unknown membership sends them all).
export function tracksMissingFrom(
  playlistId: string,
  trackIds: readonly string[],
  memberships: MembershipsByTrack,
  fromPlaylistId?: string,
): string[] {
  if (playlistId === fromPlaylistId) return [];
  if (!memberships) return [...trackIds];
  return trackIds.filter((trackId) => !memberships.get(trackId)?.has(playlistId));
}

export interface PlaylistChange {
  playlistId: string;
  change: "add" | "remove";
}

// What to do once the user presses the button: `wanted` holds only the
// playlists whose checkbox the user changed. Removing needs to know what the
// playlist holds, so it is only planned where membership is known.
export function plannedChanges(
  wanted: ReadonlyMap<string, boolean>,
  stateOf: (playlistId: string) => MembershipState,
): PlaylistChange[] {
  const changes: PlaylistChange[] = [];
  for (const [playlistId, isWanted] of wanted) {
    const state = stateOf(playlistId);
    if (isWanted && state !== "all") changes.push({ playlistId, change: "add" });
    if (!isWanted && (state === "all" || state === "some")) changes.push({ playlistId, change: "remove" });
  }
  return changes;
}
