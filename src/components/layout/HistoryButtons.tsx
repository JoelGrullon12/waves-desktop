import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { canGoBack, canGoForward, nextHistoryBounds, type HistoryBounds } from "@/lib/historyBounds";

const BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

function historyIndex(): number {
  const state: unknown = window.history.state;
  const index = typeof state === "object" && state !== null ? (state as { idx?: unknown }).idx : undefined;
  return typeof index === "number" ? index : 0;
}

// Back and forward through the pages visited, like a browser. Only the address
// of each page is kept: going back loads the page again (from TIDAL, or from
// the disk for lists in the local copy) unless its data is still in memory
// (see pageMemory.ts). Also the mouse's back/forward buttons and Alt+←/→.
export function HistoryButtons() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [bounds, setBounds] = useState<HistoryBounds>(() => {
    const index = historyIndex();
    return { index, furthestIndex: index };
  });
  const [seenKey, setSeenKey] = useState(location.key);
  if (seenKey !== location.key) {
    setSeenKey(location.key);
    setBounds((current) => nextHistoryBounds(current, historyIndex(), navigationType));
  }

  const back = canGoBack(bounds);
  const forward = canGoForward(bounds);

  useEffect(() => {
    const onMouseUp = (event: MouseEvent) => {
      // Buttons 3 and 4 are the mouse's back and forward side buttons.
      // Chromium also navigates on them by itself (on Linux): cancelling its
      // default keeps it to one step, the same on every platform.
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      if (event.button === 3 && back) void navigate(-1);
      else if (event.button === 4 && forward) void navigate(1);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
      if (event.key === "ArrowLeft" && back) void navigate(-1);
      else if (event.key === "ArrowRight" && forward) void navigate(1);
    };
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [back, forward, navigate]);

  return (
    <nav aria-label="History" className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Back"
        title="Back (Alt+←)"
        disabled={!back}
        onClick={() => void navigate(-1)}
        className={BUTTON_CLASS}
        data-testid="history-back"
      >
        <ChevronLeft className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Forward"
        title="Forward (Alt+→)"
        disabled={!forward}
        onClick={() => void navigate(1)}
        className={BUTTON_CLASS}
        data-testid="history-forward"
      >
        <ChevronRight className="size-5" aria-hidden />
      </button>
    </nav>
  );
}
