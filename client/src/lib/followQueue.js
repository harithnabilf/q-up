import { getQueue } from './api.js';
import { connectToQueue } from './socket.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const CHECK_EVERY = 2 * MINUTE; // in case a live update got lost
const CHECK_EVERY_WHEN_DOWN = 4 * SECOND;
const CHECK_EVERY_WHEN_IDLE = 30 * SECOND;
const LONG_HIDDEN = 10 * SECOND; // after this the connection of a sleeping phone is often dead
const SLEEP_AFTER = MINUTE;

/*
 * Keeps one queue up to date until the function it returns is called.
 *
 * Changes arrive over the live connection. It drops often: when a phone sleeps, when the network
 * changes, and every few minutes on Vercel. After each reconnect the server sends the current
 * queue. The page also asks over HTTP when it becomes visible, when the network is back, and
 * every now and then, so a missed update is never missed for long.
 *
 * An open connection keeps the server running, which uses up the free plan of Vercel. So there are
 * three modes:
 *   live    connected
 *   idle    nothing has changed for `idleAfter`: not connected, only asks now and then
 *   asleep  a hidden page with `sleepWhenHidden`: does nothing until someone looks at it
 *
 * live: false only loads the queue, without a connection.
 * known: true means that the page already has the queue, so it does not have to load it first.
 */
export function followQueue(
  queueId,
  { live, known, idleAfter, sleepWhenHidden },
  { onQueue, onProblem, onIdle },
) {
  const socket = live ? connectToQueue(queueId) : null;
  let mode;
  let version = 0;
  let checkFailed = false;
  let stopped = false;
  let hiddenSince = 0;
  let checkTimer;
  let idleTimer;
  let sleepTimer;

  // Setting the same mode again is useful too: the time until idle starts from zero.
  function setMode(nextMode) {
    mode = nextMode;
    onIdle(mode === 'idle');
    clearTimeout(idleTimer);
    if (socket && mode === 'live') idleTimer = setTimeout(pause, idleAfter, 'idle');
  }

  function pause(nextMode) {
    setMode(nextMode);
    socket.disconnect();
    planNextCheck();
  }

  function connectAgain() {
    setMode('live');
    socket?.disconnect().connect();
  }

  function planNextCheck() {
    clearTimeout(checkTimer);
    if (mode === 'asleep' || (!socket && !checkFailed)) return;
    let delay = CHECK_EVERY;
    if (mode === 'idle') delay = CHECK_EVERY_WHEN_IDLE;
    else if (checkFailed || !socket.connected) delay = CHECK_EVERY_WHEN_DOWN;
    checkTimer = setTimeout(check, delay);
  }

  // maxDelay is the longest time this message can have been on its way.
  function receive(queue, maxDelay) {
    if (queue.version > version) {
      version = queue.version;
      if (mode === 'idle') connectAgain();
      else setMode(mode);
    }
    checkFailed = false;
    onQueue(queue, maxDelay);
    onProblem(null);
    planNextCheck();
  }

  async function check() {
    clearTimeout(checkTimer);
    const askedAt = Date.now();
    try {
      const queue = await getQueue(queueId);
      if (!stopped) receive(queue, Date.now() - askedAt);
    } catch (error) {
      if (stopped) return;
      if (error.status === 404) {
        onProblem('missing');
        setMode('asleep');
        socket?.disconnect();
        return;
      }
      checkFailed = true;
      if (!socket?.connected || !version) onProblem('offline');
      planNextCheck();
    }
  }

  function onVisibilityChange() {
    clearTimeout(sleepTimer);
    if (document.hidden) {
      hiddenSince = Date.now();
      if (socket && sleepWhenHidden) sleepTimer = setTimeout(pause, SLEEP_AFTER, 'asleep');
      return;
    }
    if (mode !== 'live' || Date.now() - hiddenSince > LONG_HIDDEN) connectAgain();
    check();
  }

  function onOnline() {
    if (document.hidden) return;
    if (mode === 'live') connectAgain();
    check();
  }

  // A tap or a key press: someone is using the page.
  function onActivity() {
    if (mode === 'live') return setMode('live');
    if (mode !== 'idle') return;
    connectAgain();
    check();
  }

  setMode('live');
  socket?.on('queue', (queue) => receive(queue, Infinity));
  socket?.on('disconnect', planNextCheck);
  socket?.on('refetch', check);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerdown', onActivity);
  document.addEventListener('keydown', onActivity);
  window.addEventListener('online', onOnline);
  if (live && known) planNextCheck();
  else check();

  return () => {
    stopped = true;
    for (const timer of [checkTimer, idleTimer, sleepTimer]) clearTimeout(timer);
    socket?.off();
    socket?.disconnect();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('pointerdown', onActivity);
    document.removeEventListener('keydown', onActivity);
    window.removeEventListener('online', onOnline);
  };
}
