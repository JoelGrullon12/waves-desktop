import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import appIcon from "@/assets/app-icon.png";
import { cn } from "@/lib/utils";

const CONTROL_CLASS =
  "flex h-full w-11 items-center justify-center text-muted-foreground transition-colors [-webkit-app-region:no-drag] hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:outline-none";

// The window has no system frame (no white bar with File/Edit menus): this bar
// drags the window and holds its controls, the same on Linux and Windows.
export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    void window.api.windowIsMaximized().then(setIsMaximized);
    return window.api.onWindowMaximizedChange(setIsMaximized);
  }, []);

  return (
    <header
      className="flex h-8 shrink-0 items-center justify-between border-b bg-sidebar select-none [-webkit-app-region:drag]"
      onDoubleClick={(event) => {
        // Linux leaves double-click on a drag area to the page.
        if (event.target === event.currentTarget || (event.target as HTMLElement).dataset.titleDrag) {
          void window.api.windowToggleMaximize();
        }
      }}
      data-testid="title-bar"
    >
      <div className="flex items-center gap-2 pl-3" data-title-drag="true">
        <img src={appIcon} alt="" className="size-4 rounded-sm" draggable={false} data-title-drag="true" />
        <span className="text-xs font-medium text-muted-foreground" data-title-drag="true">
          Waves
        </span>
      </div>
      <div className="flex h-full items-stretch">
        <button
          type="button"
          aria-label="Minimize"
          title="Minimize"
          className={CONTROL_CLASS}
          onClick={() => void window.api.windowMinimize()}
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-label={isMaximized ? "Restore" : "Maximize"}
          title={isMaximized ? "Restore" : "Maximize"}
          className={CONTROL_CLASS}
          onClick={() => void window.api.windowToggleMaximize()}
        >
          {isMaximized ? (
            <Copy className="size-3.5 -scale-x-100" aria-hidden />
          ) : (
            <Square className="size-3.5" aria-hidden />
          )}
        </button>
        <button
          type="button"
          aria-label="Close"
          title="Close"
          className={cn(CONTROL_CLASS, "hover:bg-destructive hover:text-white focus-visible:bg-destructive focus-visible:text-white")}
          onClick={() => void window.api.windowClose()}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </header>
  );
}
