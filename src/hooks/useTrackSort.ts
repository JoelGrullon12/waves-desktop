import { formatTrackSort, parseTrackSort, trackSortPreferenceKey, type TrackSort } from "@/lib/trackSort";
import { usePreferencesStore } from "@/store/preferencesStore";

// The order one list (liked songs, a playlist) is shown in, remembered per list.
export function useTrackSort(
  listId: string,
  fallback: TrackSort,
): { sort: TrackSort; setSort: (sort: TrackSort) => void } {
  const preferenceKey = trackSortPreferenceKey(listId);
  const stored = usePreferencesStore((state) => state.values[preferenceKey]);
  const setPreference = usePreferencesStore((state) => state.setPreference);
  return {
    sort: parseTrackSort(stored, fallback),
    setSort: (sort) => setPreference(preferenceKey, formatTrackSort(sort)),
  };
}
