import { CircleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router";
import { HistoryButtons } from "@/components/layout/HistoryButtons";
import { Sidebar } from "@/components/layout/Sidebar";
import { NowPlayingPanel } from "@/components/player/NowPlayingPanel";
import { PlayerBar } from "@/components/player/PlayerBar";
import { QueuePanel } from "@/components/player/QueuePanel";
import { AddToPlaylistsDialog } from "@/components/tracks/AddToPlaylistsDialog";
import { SongInfoDialog } from "@/components/tracks/SongInfoDialog";
import { useMediaSession } from "@/hooks/useMediaSession";
import { useRemoteControlBridge } from "@/hooks/useRemoteControlBridge";
import { useCacheStore } from "@/store/cacheStore";
import { usePlayerStore } from "@/store/playerStore";
import { useUpdateStore } from "@/store/updateStore";

export function AppShell() {
  useMediaSession();
  useRemoteControlBridge();
  // A newly opened page starts at its top (the scroller is shared by pages).
  const pageScrollerRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType === "PUSH") pageScrollerRef.current?.scrollTo({ top: 0 });
  }, [location.key, navigationType]);
  const error = usePlayerStore((state) => state.error);
  const notice = usePlayerStore((state) => state.notice);
  const initPlayer = usePlayerStore((state) => state.init);

  useEffect(() => {
    initPlayer();
  }, [initPlayer]);
  const connectCache = useCacheStore((state) => state.connect);
  useEffect(() => connectCache(), [connectCache]);
  const connectUpdates = useUpdateStore((state) => state.connect);
  useEffect(() => connectUpdates(), [connectUpdates]);
  // The tray menu's playback items (while the window may be hidden).
  useEffect(
    () =>
      window.api.onTrayCommand((command) => {
        const player = usePlayerStore.getState();
        if (command === "toggle-play") void player.togglePlay();
        else if (command === "next") void player.next();
      }),
    [],
  );

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        {/* "Now playing" covers the sidebar and the page but not the queue,
            which takes its own column and narrows the page instead of hiding it. */}
        <div className="relative flex min-w-0 flex-1">
          <Sidebar />
          <main className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-12 shrink-0 items-center px-5">
              <HistoryButtons />
            </div>
            {/* The page scrolls under the history buttons, which stay put. */}
            <div
              ref={pageScrollerRef}
              // Pages keep their padding, but the history bar already spaces the top.
              className="min-h-0 flex-1 overflow-y-auto [&>*:first-child]:pt-1"
              data-testid="page-scroller"
            >
              <Outlet />
            </div>
          </main>
          <NowPlayingPanel />
        </div>
        <QueuePanel />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-center gap-2 border-t border-destructive/30 bg-destructive/10 px-4 py-1.5 text-xs text-destructive"
        >
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {notice && !error && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-t border-border bg-muted px-4 py-1.5 text-xs text-muted-foreground"
        >
          <span>{notice}</span>
        </div>
      )}

      <PlayerBar />
      <AddToPlaylistsDialog />
      <SongInfoDialog />
    </div>
  );
}