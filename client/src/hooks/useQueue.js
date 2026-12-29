import { useCallback, useEffect, useState } from 'react';
import { followQueue } from '../lib/followQueue.js';
import { newerQueue } from '../lib/queueState.js';

const HALF_AN_HOUR = 30 * 60_000;

// The newest state of the queue. It is kept outside of the page, so when the visitor goes on to
// the next page, that page has the queue right away.
let newest = null;

/*
 * The queue, kept up to date for as long as the page is open. See lib/followQueue.js for how, and
 * for the options.
 *
 * problem is null, 'missing' (no such queue) or 'offline' (no way to reach the server right now).
 * idle is true when nothing has changed for so long that the live connection was closed.
 */
export function useQueue(
  queueId,
  { live = true, idleAfter = HALF_AN_HOUR, sleepWhenHidden = false } = {},
) {
  const [queue, setQueue] = useState(() => (newest?.id === queueId ? newest : null));
  const [problem, setProblem] = useState(null);
  const [idle, setIdle] = useState(false);

  const accept = useCallback((incoming, maxDelay) => {
    newest = newerQueue(newest, incoming, { maxDelay });
    setQueue(newest);
  }, []);

  useEffect(
    () =>
      followQueue(
        queueId,
        { live, known: newest?.id === queueId, idleAfter, sleepWhenHidden },
        { onQueue: accept, onProblem: setProblem, onIdle: setIdle },
      ),
    [queueId, live, idleAfter, sleepWhenHidden, accept],
  );

  return { queue, problem, idle, accept };
}
