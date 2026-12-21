import { useEffect } from "react";
import { artworkUrl, LARGE_ARTWORK_SIZE, largeArtworkUrl } from "@/lib/tidalImage";
import { usePlayerStore } from "@/store/playerStore";

function mediaSessionSupported(): boolean {
  return "mediaSession" in navigator && "MediaMetadata" in window;
}

// Bridges playback state to the OS media controls (keyboard media keys, OS
// lock screen / media panel). The handler references are empty by default and
// must be assigned so the browser shows the controls.
export function useMediaSession(): void {
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const position = usePlayerStore((state) => state.position);
  const duration = usePlayerStore((state) => state.duration);

  useEffect(() => {
    if (!mediaSessionSupported()) return;
    const store = usePlayerStore.getState();

    navigator.mediaSession.setActionHandler("play", () => void store.togglePlay());
    navigator.mediaSession.setActionHandler("pause", () => void store.togglePlay());
    navigator.mediaSession.setActionHandler("previoustrack", () => void store.previous());
    navigator.mediaSession.setActionHandler("nexttrack", () => void store.next());
    navigator.mediaSession.setActionHandler("seekto", (details) => {
      if (details.seekTime != null) void store.seek(details.seekTime);
    });

    return () => {
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
      navigator.mediaSession.setActionHandler("previoustrack", null);
      navigator.mediaSession.setActionHandler("nexttrack", null);
      navigator.mediaSession.setActionHandler("seekto", null);
    };
  }, []);

  useEffect(() => {
    if (!mediaSessionSupported()) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = "none";
      return;
    }

    // The system picks the size it needs; the list's own file stays as a
    // fallback in case a cover has no large version.
    const cover = currentTrack.album?.cover;
    const largeArtwork = largeArtworkUrl(cover);
    const normalArtwork = artworkUrl(cover, 640);
    const largeSize = `${LARGE_ARTWORK_SIZE}x${LARGE_ARTWORK_SIZE}`;
    const artwork: MediaImage[] = [];
    if (normalArtwork && normalArtwork !== largeArtwork) {
      artwork.push({ src: normalArtwork, sizes: "320x320", type: "image/jpeg" });
    }
    if (largeArtwork) artwork.push({ src: largeArtwork, sizes: largeSize, type: "image/jpeg" });

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artists.map((artist) => artist.name).join(", "),
      album: currentTrack.album?.title ?? undefined,
      artwork,
    });
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!mediaSessionSupported() || !currentTrack) return;
    const total = duration || currentTrack.duration;
    if (total <= 0) return;
    // Right after a track change the position can still be the previous
    // track's (or a few ms past the end); Chromium throws on a position beyond
    // the duration, and an exception in an effect takes the whole window down.
    navigator.mediaSession.setPositionState({
      duration: total,
      playbackRate: 1,
      position: Math.min(Math.max(0, position), total),
    });
  }, [position, duration, currentTrack]);
}