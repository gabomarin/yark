import { useEffect, type RefObject } from "react";

/** Scroll `viewportRef` to top whenever `scrollResetKey` changes. */
export function useScrollResetOnKey(
  viewportRef: RefObject<HTMLElement | null>,
  scrollResetKey: string | number | undefined,
): void {
  useEffect(() => {
    if (scrollResetKey === undefined) return;
    const viewport = viewportRef.current;
    if (viewport !== null) viewport.scrollTop = 0;
  }, [scrollResetKey, viewportRef]);
}
