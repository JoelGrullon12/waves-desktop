import { useEffect } from "react";
import { queryClient } from "@/lib/queryClient";
import { artworkUrl } from "@/lib/tidalImage";
import { useCacheStore } from "@/store/cacheStore";
import { useLikedStore } from "@/store/likedStore";
import { usePlayerStore } from "@/store/playerStore";
import { useQueueStore } from "@/store/queueStore";
import type { RemoteState } from "@/types/player";
import type { TrackCredit } from "@/types/track";

// How often the position is sent while nothing else changes; the phone moves
// its own progress bar in between.
const POSITION_PUBLISH_INTERVAL_MS = 5000;
// Credits rarely change; same reuse as the "Now playing" panel.
const CREDITS_STALE_MS = 60 * 60 * 1000;

// The user's own data about the playing track, fetched once per track (and
// shared with the "Now playing" panel through the same query keys).
interface TrackDetails {
  trackId: string;
  playCount: number | null;
  playlists: string[];
  credits: RemoteState["credits"];
}

function groupCredits(credits: TrackCredit[]): RemoteState["credits"] {
  const byRole = new Map<string, string[]>();
  for (const credit of credits) {
    const names = byRole.get(credit.role) ?? [];
    if (!names.includes(credit.name)) names.push(credit.name);
    byRole.set(credit.role, names);
  }
  return [...byRole].map(([role, names]) => ({ role, names }));
}

async function fetchTrackDetails(trackId: string): Promise<TrackDetails> {
  const cacheStatus = useCacheStore.getState().status;
  const isCacheReady = Boolean(cacheStatus?.isEnabled && cacheStatus.refreshedAt);
  const [playCounts, memberships, credits] = await Promise.all([
    queryClient
      .fetchQuery({ queryKey: ["play-counts", [trackId]], queryFn: () => window.api.getPlayCounts([trackId]) })
      .catch(() => null),
    isCacheReady
      ? queryClient
          .fetchQuery({
            queryKey: ["cache-memberships", trackId],
            queryFn: () => window.api.getCacheMemberships([trackId]),
          })
          .catch(() => null)
      : Promise.resolve(null),
    queryClient
      .fetchQuery({
        queryKey: ["track-credits", trackId],
        queryFn: () => window.api.getTrackCredits(trackId),
        staleTime: CREDITS_STALE_MS,
      })
      .catch(() => [] as TrackCredit[]),
  ]);
  return {
    trackId,
    playCount: playCounts ? (playCounts[trackId] ?? 0) : null,
    playlists: memberships?.[trackId]?.playlists.map((playlist) => playlist.title) ?? [],
    credits: groupCredits(credits),
  };
}

function currentRemoteState(details: TrackDetails | null): RemoteState {
  const player = usePlayerStore.getState();
  const queue = useQueueStore.getState();
  const track = player.currentTrack;
  const trackDetails = track && details?.trackId === String(track.id) ? details : null;
  return {
    trackId: track ? String(track.id) : null,
    title: track?.title ?? null,
    artist: track ? track.artists.map((artist) => artist.name).join(", ") : null,
    album: track?.album?.title ?? null,
    artworkUrl: track?.album?.cover ? (artworkUrl(track.album.cover, 640) ?? null) : null,
    isPlaying: player.isPlaying,
    positionSeconds: player.position,
    durationSeconds: player.duration || track?.duration || 0,
    volume: player.volume,
    shuffleEnabled: queue.shuffleEnabled,
    repeatMode: queue.repeatMode,
    isLiked: track ? useLikedStore.getState().likedIds.has(track.id) : false,
    isExplicit: track?.isExplicit === true,
    playCount: trackDetails?.playCount ?? null,
    playlists: trackDetails?.playlists ?? [],
    credits: trackDetails?.credits ?? [],
  };
}

// Connects the player to the phone remote: runs the commands a phone sends
// and tells the phones what is playing.
export function useRemoteControlBridge(): void {
  useEffect(() => {
    let details: TrackDetails | null = null;
    const publish = () => void window.api.publishRemoteState(currentRemoteState(details)).catch(() => {});

    // The track's details arrive a moment after the track itself.
    const loadDetails = (trackId: string | null) => {
      if (!trackId || details?.trackId === trackId) return;
      void fetchTrackDetails(trackId).then((loaded) => {
        if (String(usePlayerStore.getState().currentTrack?.id ?? "") !== loaded.trackId) return;
        details = loaded;
        publish();
      });
    };

    const stopCommands = window.api.onRemoteCommand((command) => {
      const player = usePlayerStore.getState();
      if (command.type === "play" && !player.isPlaying) void player.togglePlay();
      else if (command.type === "pause" && player.isPlaying) void player.togglePlay();
      else if (command.type === "next") void player.next();
      else if (command.type === "previous") void player.previous();
      else if (command.type === "set_volume") player.setVolume(command.value);
      else if (command.type === "seek") void player.seek(command.value);
      else if (command.type === "toggle_shuffle") void player.toggleShuffle();
      else if (command.type === "cycle_repeat") player.cycleRepeatMode();
      else if (command.type === "set_like" && player.currentTrack) {
        void useLikedStore
          .getState()
          .setLiked(player.currentTrack, command.value)
          .then((result) => {
            if (!result.success) player.showNotice(`Could not update your library: ${result.error}`);
          });
      }
    });

    // Track, play/pause and volume changes go out at once. A jump in position
    // (a seek) does too; ordinary progress waits for the interval below.
    const stopWatchingPlayer = usePlayerStore.subscribe((state, previous) => {
      if (state.currentTrack !== previous.currentTrack) {
        loadDetails(state.currentTrack ? String(state.currentTrack.id) : null);
      }
      const changed =
        state.currentTrack !== previous.currentTrack ||
        state.isPlaying !== previous.isPlaying ||
        state.volume !== previous.volume ||
        state.duration !== previous.duration ||
        Math.abs(state.position - previous.position) > 2;
      if (changed) publish();
    });
    const stopWatchingQueue = useQueueStore.subscribe((state, previous) => {
      if (state.shuffleEnabled !== previous.shuffleEnabled || state.repeatMode !== previous.repeatMode) publish();
    });
    const stopWatchingLikes = useLikedStore.subscribe((state, previous) => {
      if (state.likedIds !== previous.likedIds) publish();
    });
    const timer = window.setInterval(() => {
      if (usePlayerStore.getState().isPlaying) publish();
    }, POSITION_PUBLISH_INTERVAL_MS);
    const currentTrack = usePlayerStore.getState().currentTrack;
    loadDetails(currentTrack ? String(currentTrack.id) : null);
    publish();

    return () => {
      stopCommands();
      stopWatchingPlayer();
      stopWatchingQueue();
      stopWatchingLikes();
      window.clearInterval(timer);
    };
  }, []);
}
