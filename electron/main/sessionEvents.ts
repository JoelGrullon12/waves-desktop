// A TIDAL session can end without the user asking: TIDAL stops accepting its
// refresh token (revoked, or expired after a long time off). The main process
// then signs out and tells the window, which goes back to the sign-in screen
// instead of showing "not authenticated" errors.
export const SESSION_ENDED_CHANNEL = "session:ended";

const listeners = new Set<() => void>();

export function onSessionEnded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reportSessionEnded(): void {
  for (const listener of listeners) listener();
}
