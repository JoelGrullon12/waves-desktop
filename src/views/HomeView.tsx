import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { HorizontalScroll } from "@/components/media/HorizontalScroll";
import { MediaCard } from "@/components/media/MediaCard";
import { TrackList } from "@/components/tracks/TrackList";
import { playCountLabels, useTopPlayedTracks } from "@/hooks/useTopPlayedTracks";
import { errorMessage, logToTerminal } from "@/lib/logger";
import { albumToMedia, playlistToMedia } from "@/lib/mediaCards";
import { playMedia } from "@/lib/mediaPlayback";
import { randomSubset } from "@/lib/random";
import { tidalCatalogService } from "@/services/tidalCatalogService";
import type { AlbumSummary, MediaSummary, PlaylistSummary } from "@/types/media";

const HOME_LIBRARY_CARDS = 10;
const HOME_QUERY_OPTIONS = {
  staleTime: 5 * 60 * 1000,
} as const;
// Recent albums are also kept on disk by the main process for
// hours, so coming back to Home after its data was let go (see pageMemory.ts)
// reads the disk, not TIDAL.
const HOME_SLOW_ROW_OPTIONS = {
  staleTime: 60 * 60 * 1000,
} as const;

interface HomeSectionProps {
  title: string;
  isLoading: boolean;
  error?: string | null;
  isEmpty?: boolean;
  emptyText?: string;
  children: ReactNode;
}

function HomeSection({
  title,
  isLoading,
  error,
  isEmpty,
  emptyText,
  children,
}: HomeSectionProps) {
  const showContent = !isLoading && !error && !isEmpty;
  return (
    <section className="mb-8">
      {/* Horizontal rows print their own title next to the scroll arrows once the
          content shows, so the section only titles the loading/error/empty states. */}
      {!showContent && <h2 className="mb-2 text-lg font-bold">{title}</h2>}
      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
        </div>
      )}
      {!isLoading && error && (
        <p role="alert" className="py-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {!isLoading && !error && isEmpty && (
        <p className="py-4 text-sm text-muted-foreground">{emptyText ?? "Nothing here yet."}</p>
      )}
      {showContent && children}
    </section>
  );
}

const MOST_LISTENED_LIMIT = 10;
const MOST_LISTENED_SOURCE = {
  sourceType: "stats",
  sourceId: "most-listened",
  sourceTitle: "Most listened",
  sourcePath: "/",
};

// The tracks played most in this app, from the local statistics. Hidden until
// something has been played long enough to count.
function MostListened() {
  const topPlayed = useTopPlayedTracks(MOST_LISTENED_LIMIT, null);
  const details = useMemo(
    () => playCountLabels(topPlayed.data?.playCountById ?? new Map()),
    [topPlayed.data],
  );
  const tracks = topPlayed.data?.tracks ?? [];
  if (tracks.length === 0) return null;
  return (
    <section className="mb-8" data-testid="most-listened">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-lg font-bold">Most listened</h2>
        <Link to="/favorites" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
          Recent favorites
        </Link>
      </div>
      <TrackList tracks={tracks} source={MOST_LISTENED_SOURCE} detailByTrackId={details} />
    </section>
  );
}

export function HomeView() {
  const navigate = useNavigate();
  const [playError, setPlayError] = useState<string | null>(null);

  const playlistsQuery = useQuery({
    queryKey: ["user-playlists"],
    queryFn: async (): Promise<PlaylistSummary[]> => {
      const result = await tidalCatalogService.getUserPlaylists();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    ...HOME_QUERY_OPTIONS,
  });

  const recentAlbumsQuery = useQuery({
    queryKey: ["recent-albums"],
    queryFn: async (): Promise<AlbumSummary[]> => {
      const result = await tidalCatalogService.getRecentAlbums();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    ...HOME_SLOW_ROW_OPTIONS,
  });

  const libraryCards = useMemo(
    () => randomSubset((playlistsQuery.data ?? []).map(playlistToMedia), HOME_LIBRARY_CARDS),
    [playlistsQuery.data],
  );
  const recentAlbumCards = useMemo(
    () => (recentAlbumsQuery.data ?? []).map(albumToMedia),
    [recentAlbumsQuery.data],
  );
  const openMedia = (media: MediaSummary): void => {
    if (media.type === "album") {
      navigate(`/albums/${media.id}`);
      return;
    }
    if (media.type === "playlist") {
      navigate(`/playlists/${media.id}`);
      return;
    }
    navigate(`/mixes/${media.mixType ?? "playlists"}/${media.id}`);
  };

  const startPlayback = async (media: MediaSummary, shuffle: boolean): Promise<void> => {
    setPlayError(null);
    try {
      await playMedia(media, shuffle);
    } catch (error) {
      const message = errorMessage(error);
      logToTerminal("error", `home playback failed: ${message}`);
      setPlayError(message);
    }
  };

  return (
    <div className="p-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold">Home</h1>
        {playError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            Couldn't start playback: {playError}
          </p>
        )}
      </header>

      <HomeSection
        title="Your library"
        isLoading={playlistsQuery.isLoading}
        error={playlistsQuery.error ? playlistsQuery.error.message : null}
        isEmpty={libraryCards.length === 0}
        emptyText="Save playlists to see them here."
      >
        <HorizontalScroll title="Your library">
          {libraryCards.map((media) => (
            <MediaCard
              key={media.id}
              media={media}
              onOpen={openMedia}
              onPlay={(item) => startPlayback(item, false)}
              onShuffle={(item) => startPlayback(item, true)}
            />
          ))}
        </HorizontalScroll>
      </HomeSection>

      <HomeSection
        title="New Releases"
        isLoading={recentAlbumsQuery.isLoading}
        error={recentAlbumsQuery.error ? recentAlbumsQuery.error.message : null}
        isEmpty={recentAlbumCards.length === 0}
        emptyText="Follow artists to see their latest releases."
      >
        <HorizontalScroll title="New Releases">
          {recentAlbumCards.map((media) => (
            <MediaCard
              key={media.id}
              media={media}
              onOpen={openMedia}
              onPlay={(item) => startPlayback(item, false)}
              onShuffle={(item) => startPlayback(item, true)}
            />
          ))}
        </HorizontalScroll>
      </HomeSection>

      <MostListened />
    </div>
  );
}
