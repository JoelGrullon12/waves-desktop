import { PREFERENCE_KEYS, readBooleanPreference } from "@/lib/preferences";
import {
  formatTrackSort,
  parseTrackSort,
  trackSortPreferenceKey,
  visibleTrackSort,
  type TrackSort,
} from "@/lib/trackSort";
import { usePreferencesStore } from "@/store/preferencesStore";

// The order one list (liked songs, a playlist) is shown in, remembered per list.
export function useTrackSort(
  listId: string,
  fallback: TrackSort,
): { sort: TrackSort; setSort: (sort: TrackSort) => void } {
  const preferenceKey = trackSortPreferenceKey(listId);
  const stored = usePreferencesStore((state) => state.values[preferenceKey]);
  const isPlaysColumnShown = usePreferencesStore((state) =>
    readBooleanPreference(state.values, PREFERENCE_KEYS.showPlaysColumn, true),
  );
  const setPreference = usePreferencesStore((state) => state.setPreference);
  return {
    sort: visibleTrackSort(parseTrackSort(stored, fallback), fallback, isPlaysColumnShown),
    setSort: (sort) => setPreference(preferenceKey, formatTrackSort(sort)),
  };
}
