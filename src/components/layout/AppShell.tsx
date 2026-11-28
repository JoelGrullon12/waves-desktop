import { CircleAlert } from "lucide-react";
import { useEffect } from "react";
import { Outlet } from "react-router";
import { Sidebar } from "@/components/layout/Sidebar";
import { NowPlayingPanel } from "@/components/player/NowPlayingPanel";
import { PlayerBar } from "@/components/player/PlayerBar";
import { QueuePanel } from "@/components/player/QueuePanel";
import { AddToPlaylistsDialog } from "@/components/tracks/AddToPlaylistsDialog";
import { useMediaSession } from "@/hooks/useMediaSession";
import { useRemoteControlBridge } from "@/hooks/useRemoteControlBridge";
import { useCacheStore } from "@/store/cacheStore";
import { usePlayerStore } from "@/store/playerStore";
import { useUpdateStore } from "@/store/updateStore";

export function AppShell() {
  useMediaSession();
  useRemoteControlBridge();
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

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <div className="relative flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        <NowPlayingPanel />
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
    </div>
  );
}