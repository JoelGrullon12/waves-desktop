import { create } from "zustand";
import type { AppUpdateStatus } from "@/types/player";

// State of the automatic updates, pushed by the main process (appUpdater.ts).
// Settings drives it; the sidebar only reads it to show its notice.

interface UpdateStore {
  status: AppUpdateStatus | null;
  connect: () => () => void;
  check: () => Promise<void>;
  download: () => Promise<void>;
  install: () => Promise<void>;
  setPrerelease: (allowPrerelease: boolean) => Promise<void>;
}

export const useUpdateStore = create<UpdateStore>((set) => {
  const accept = (status: AppUpdateStatus) => set({ status });
  return {
    status: null,
    connect: () => {
      void window.api.getUpdateStatus().then(accept).catch(() => {});
      return window.api.onUpdateStatus(accept);
    },
    check: async () => accept(await window.api.checkForUpdates()),
    download: async () => accept(await window.api.downloadUpdate()),
    install: () => window.api.installUpdate(),
    setPrerelease: async (allowPrerelease) => accept(await window.api.setUpdatePrerelease(allowPrerelease)),
  };
});

// An update the user can act on: offered for download or ready to install.
export function isActionableUpdate(status: AppUpdateStatus): boolean {
  return (
    status.availableVersion !== null && (status.phase === "available" || status.phase === "downloaded")
  );
}
