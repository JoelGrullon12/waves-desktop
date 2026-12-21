import { useEffect, useMemo, useState } from "react";
import { filterTracks } from "@/lib/textSearch";
import type { Track } from "@/types/track";

// Search inside a list of tracks. It covers the tracks loaded so far (all of
// them once the list's background walk ends); a new `resetKey` (another
// playlist, say) clears it.
export function useListFilter(tracks: Track[], resetKey?: string) {
  const [filterText, setFilterText] = useState("");
  useEffect(() => setFilterText(""), [resetKey]);
  const isFiltering = filterText.trim() !== "";
  const filteredTracks = useMemo(
    () => (isFiltering ? filterTracks(tracks, filterText) : []),
    [tracks, filterText, isFiltering],
  );
  return { filterText, setFilterText, isFiltering, filteredTracks };
}
