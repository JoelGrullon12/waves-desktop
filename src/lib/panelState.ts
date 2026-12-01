// Which side panels are open. "Now playing" brings the queue along; closing it
// takes the queue away again only if it was not already open before, so a
// queue the user opened on purpose stays where it was.
export interface PanelState {
  isQueueOpen: boolean;
  isNowPlayingOpen: boolean;
  queueOpenedWithNowPlaying: boolean;
}

export const CLOSED_PANELS: PanelState = {
  isQueueOpen: false,
  isNowPlayingOpen: false,
  queueOpenedWithNowPlaying: false,
};

export function withNowPlaying(state: PanelState, open: boolean): PanelState {
  if (open) {
    if (state.isNowPlayingOpen) return state;
    return {
      isNowPlayingOpen: true,
      isQueueOpen: true,
      queueOpenedWithNowPlaying: !state.isQueueOpen,
    };
  }
  if (!state.isNowPlayingOpen) return state;
  return {
    isNowPlayingOpen: false,
    isQueueOpen: state.queueOpenedWithNowPlaying ? false : state.isQueueOpen,
    queueOpenedWithNowPlaying: false,
  };
}

// Toggling the queue by hand makes it the user's choice from then on.
export function withQueue(state: PanelState, open: boolean): PanelState {
  return { ...state, isQueueOpen: open, queueOpenedWithNowPlaying: false };
}
