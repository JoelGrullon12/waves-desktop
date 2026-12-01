import { create } from "zustand";
import type { Track } from "@/types/track";

export interface PlaylistDialogOptions {
  // The playlist the tracks were picked from: they are known to be in it
  // even without the local copy of the library.
  fromPlaylistId?: string;
  // Opens with the "new playlist" field ready ("New playlist with N songs").
  startWithNewPlaylist?: boolean;
}

// The "Add to playlists" dialog is opened from context menus that close as
// soon as an entry is clicked, so the dialog lives once at the app shell and
// is told which tracks to add through this store.
interface PlaylistDialogStore {
  tracks: Track[] | null;
  options: PlaylistDialogOptions;
  open: (tracks: Track[], options?: PlaylistDialogOptions) => void;
  close: () => void;
}

export const usePlaylistDialogStore = create<PlaylistDialogStore>((set) => ({
  tracks: null,
  options: {},
  open: (tracks, options = {}) => set({ tracks, options }),
  close: () => set({ tracks: null, options: {} }),
}));
