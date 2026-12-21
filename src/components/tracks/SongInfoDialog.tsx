import { Dialog } from "@base-ui/react/dialog";
import { Music, X } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { ContentBadges } from "@/components/media/ContentBadges";
import { ArtistLinks } from "@/components/tracks/ArtistLinks";
import { TrackInfo } from "@/components/tracks/TrackInfo";
import { formatDuration } from "@/lib/format";
import { artworkUrl } from "@/lib/tidalImage";
import { useSongInfoDialogStore } from "@/store/songInfoDialogStore";

// "Song info" from a right-click menu: what "Now playing" shows about a track
// (plays, playlists, credits) without its lyrics or the queue, for any track.
export function SongInfoDialog() {
  const track = useSongInfoDialogStore((state) => state.track);
  const close = useSongInfoDialogStore((state) => state.close);
  const location = useLocation();

  // Following a link (artist, album, playlist, credit) leaves the dialog behind.
  useEffect(() => close(), [location.pathname, location.search, close]);

  const cover = track?.album?.cover ? artworkUrl(track.album.cover, 320) : undefined;

  return (
    <Dialog.Root open={track !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Popup
          data-testid="song-info"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[34rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none"
        >
          {track && (
            <>
              <div className="flex items-start gap-4 border-b border-border p-4">
                {cover ? (
                  <img src={cover} alt="" className="size-24 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="flex size-24 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Music className="size-8 text-muted-foreground" aria-hidden />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <Dialog.Title className="text-lg leading-tight font-bold" data-testid="song-info-title">
                    {track.title}
                    <ContentBadges
                      isExplicit={track.isExplicit}
                      isAiGenerated={track.isAiGenerated}
                      className="ml-2 -translate-y-0.5"
                    />
                  </Dialog.Title>
                  <p className="mt-1 truncate text-sm">
                    <ArtistLinks artists={track.artists} />
                  </p>
                  {track.album && (
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {track.album.id ? (
                        <Link to={`/albums/${track.album.id}`} className="hover:text-foreground hover:underline">
                          {track.album.title}
                        </Link>
                      ) : (
                        track.album.title
                      )}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{formatDuration(track.duration)}</p>
                </div>
                <Dialog.Close
                  aria-label="Close"
                  className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" aria-hidden />
                </Dialog.Close>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <TrackInfo track={track} onNavigate={close} />
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
