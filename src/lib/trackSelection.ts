// Which rows of a track list are selected. A plain click selects one row,
// Ctrl (Cmd) adds or removes a row, Shift selects the range from the last
// plain/Ctrl click (the anchor) to the clicked row in the order shown.
export interface TrackSelection {
  selectedIds: ReadonlySet<string>;
  anchorId: string | null;
}

export const EMPTY_SELECTION: TrackSelection = { selectedIds: new Set(), anchorId: null };

export interface SelectionClick {
  trackId: string;
  isToggle: boolean;
  isRange: boolean;
}

export function selectTrack(
  selection: TrackSelection,
  click: SelectionClick,
  orderedIds: readonly string[],
): TrackSelection {
  const { trackId, isToggle, isRange } = click;
  if (isRange && selection.anchorId !== null) {
    const anchorIndex = orderedIds.indexOf(selection.anchorId);
    const clickedIndex = orderedIds.indexOf(trackId);
    if (anchorIndex !== -1 && clickedIndex !== -1) {
      const [start, end] = anchorIndex < clickedIndex ? [anchorIndex, clickedIndex] : [clickedIndex, anchorIndex];
      const range = orderedIds.slice(start, end + 1);
      // Ctrl+Shift adds the range to what was already selected.
      const selectedIds = new Set(isToggle ? [...selection.selectedIds, ...range] : range);
      return { selectedIds, anchorId: selection.anchorId };
    }
  }
  if (isToggle) {
    const selectedIds = new Set(selection.selectedIds);
    if (selectedIds.has(trackId)) selectedIds.delete(trackId);
    else selectedIds.add(trackId);
    return { selectedIds, anchorId: trackId };
  }
  return { selectedIds: new Set([trackId]), anchorId: trackId };
}

// The selected tracks in the order the list shows them.
export function selectedInOrder<Item extends { id: string }>(
  items: readonly Item[],
  selection: TrackSelection,
): Item[] {
  return items.filter((item) => selection.selectedIds.has(item.id));
}
