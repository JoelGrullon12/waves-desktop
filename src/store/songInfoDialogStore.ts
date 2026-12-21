import { create } from "zustand";
import type { Track } from "@/types/track";

// "Song info" is opened from context menus that close as soon as an entry is
// clicked, so the dialog lives once at the app shell and is told which track
// to show through this store (like the "Add to playlists" dialog).
interface SongInfoDialogStore {
  track: Track | null;
  open: (track: Track) => void;
  close: () => void;
}

export const useSongInfoDialogStore = create<SongInfoDialogStore>((set) => ({
  track: null,
  open: (track) => set({ track }),
  close: () => set({ track: null }),
}));
