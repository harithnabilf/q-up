import { useCallback, useEffect, useState } from 'react';
import { getQueue } from '../lib/api.js';
import { newerQueue } from '../lib/queueState.js';
import { connectToQueue } from '../lib/socket.js';

const CHECK_EVERY = 25_000; // in case a live update got lost
const CHECK_EVERY_WHEN_DOWN = 4_000;
const LONG_HIDDEN = 10_000; // after this the connection of a sleeping phone is often dead
const MERCHANT_SLEEP = 60_000;

/*
 * Keeps one queue up to date for as long as the page is open.
 *
 * Changes arrive over the live connection. It drops often: when a phone sleeps, when the network
 * changes, and every few minutes on Vercel. After each reconnect the server sends the current
 * queue. The page also asks over HTTP when it becomes visible, when the network is back, and
 * every now and then, so a missed update is never missed for long.
 *
 * live: false only loads the queue, without a connection.
 * sleepWhenHidden: true closes the connection when the page is in the background for a while.
 *
 * problem is null, 'missing' (no such queue) or 'offline' (no way to reach the server right now).
 */
export function useQueue(queueId, { live = true, sleepWhenHidden = false } = {}) {
  const [queue, setQueue] = useState(null);
  const [problem, setProblem] = useState(null);

  const accept = useCallback((incoming) => {
    setQueue((current) => newerQueue(current, incoming));
  }, []);

  useEffect(() => {
    const socket = live ? connectToQueue(queueId) : null;
    let stopped = false;
    let loaded = false;
    let checkTimer;
    let sleepTimer;
    let hiddenSince = 0;

    function receive(latest) {
      loaded = true;
      accept(latest);
      setProblem(null);
    }

    async function check() {
      clearTimeout(checkTimer);
      let failed = false;
      try {
        const latest = await getQueue(queueId);
        if (stopped) return;
        receive(latest);
      } catch (error) {
        if (stopped) return;
        if (error.status === 404) {
          setProblem('missing');
          socket?.disconnect();
          return;
        }
        failed = true;
        if (!loaded || !socket?.connected) setProblem('offline');
      }
      const healthy = socket?.connected && !failed;
      if (socket || failed) checkIn(healthy ? CHECK_EVERY : CHECK_EVERY_WHEN_DOWN);
    }

    function checkIn(delay) {
      clearTimeout(checkTimer);
      checkTimer = setTimeout(check, delay);
    }

    function reconnect() {
      socket?.disconnect().connect();
      check();
    }

    function sleep() {
      socket.disconnect();
      clearTimeout(checkTimer);
    }

    function onVisibilityChange() {
      clearTimeout(sleepTimer);
      if (document.hidden) {
        hiddenSince = Date.now();
        if (socket && sleepWhenHidden) sleepTimer = setTimeout(sleep, MERCHANT_SLEEP);
      } else if (Date.now() - hiddenSince > LONG_HIDDEN) {
        reconnect();
      } else {
        check();
      }
    }

    function onOnline() {
      if (!document.hidden) reconnect();
    }

    socket?.on('queue', receive);
    socket?.on('disconnect', () => checkIn(CHECK_EVERY_WHEN_DOWN));
    socket?.on('refetch', check);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    check();

    return () => {
      stopped = true;
      clearTimeout(checkTimer);
      clearTimeout(sleepTimer);
      socket?.off();
      socket?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [queueId, live, sleepWhenHidden, accept]);

  return { queue, problem, accept };
}
