import { useEffect, useRef } from 'react';
import { useUiStore } from '../../ui/uiStore';

let activeOverlayCount = 0;

function syncOverlayState(): void {
  useUiStore.getState().setOverlayActive(activeOverlayCount > 0);
}

/**
 * Ref-counted lock for `useUiStore.overlayActive`, so opening a modal on top of a panel
 * (or closing one while another remains open) keeps keyboard/swipe navigation disabled cleanly.
 */
export function useOverlayLock(active: boolean): void {
  const lockedRef = useRef(false);

  useEffect(() => {
    if (active && !lockedRef.current) {
      lockedRef.current = true;
      activeOverlayCount += 1;
      syncOverlayState();
    } else if (!active && lockedRef.current) {
      lockedRef.current = false;
      activeOverlayCount = Math.max(0, activeOverlayCount - 1);
      syncOverlayState();
    }
  }, [active]);

  useEffect(() => {
    return () => {
      if (lockedRef.current) {
        lockedRef.current = false;
        activeOverlayCount = Math.max(0, activeOverlayCount - 1);
        syncOverlayState();
      }
    };
  }, []);
}

export function resetOverlayLockForTests(): void {
  activeOverlayCount = 0;
  useUiStore.getState().setOverlayActive(false);
}
