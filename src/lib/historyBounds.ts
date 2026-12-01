// Whether the back and forward buttons can move. React Router numbers history
// entries (`history.state.idx`); a new page drops every entry after it, as in
// a browser, so the furthest reachable entry is remembered here.
export interface HistoryBounds {
  index: number;
  furthestIndex: number;
}

export type NavigationKind = "PUSH" | "POP" | "REPLACE";

export function nextHistoryBounds(previous: HistoryBounds, index: number, kind: NavigationKind): HistoryBounds {
  if (kind === "PUSH") return { index, furthestIndex: index };
  return { index, furthestIndex: Math.max(previous.furthestIndex, index) };
}

export function canGoBack(bounds: HistoryBounds): boolean {
  return bounds.index > 0;
}

export function canGoForward(bounds: HistoryBounds): boolean {
  return bounds.index < bounds.furthestIndex;
}
