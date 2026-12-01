import { useEffect, useState } from "react";

// Length of the side panels' open/close animations (see App.css).
export const PANEL_ANIMATION_MS = 250;

// Keeps a panel mounted while its closing animation plays, then lets it go, so
// a closed panel costs nothing but can still animate out.
export function usePresence(isOpen: boolean, exitMilliseconds: number): { isMounted: boolean; isClosing: boolean } {
  const [isMounted, setIsMounted] = useState(isOpen);
  if (isOpen && !isMounted) setIsMounted(true);

  useEffect(() => {
    if (isOpen || !isMounted) return;
    const timer = setTimeout(() => setIsMounted(false), exitMilliseconds);
    return () => clearTimeout(timer);
  }, [isOpen, isMounted, exitMilliseconds]);

  return { isMounted: isOpen || isMounted, isClosing: !isOpen && isMounted };
}
