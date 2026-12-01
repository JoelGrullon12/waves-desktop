import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { TitleBar } from "./components/layout/TitleBar";

// The title bar sits outside the error boundary: even a page that failed to
// render can still be moved, minimized and closed.
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <div className="flex h-screen flex-col bg-background text-foreground">
      <TitleBar />
      <div className="min-h-0 flex-1">
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </div>
    </div>
  </React.StrictMode>,
);
