import { useEffect } from 'react';

// Keeps the screen on while active, on phones that support it. The lock is lost whenever the page
// is hidden, so it is asked for again when the page comes back.
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock = null;
    let stopped = false;

    async function request() {
      if (document.hidden) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (stopped) lock.release();
      } catch {
        // Not allowed, for example in battery saver mode. The page works without it.
      }
    }

    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release();
    };
  }, [active]);
}
