import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { checkAdminKey } from '../lib/api.js';
import { loadAdminKey, saveAdminKey } from '../lib/storage.js';

const TRY_AGAIN_AFTER = 4000;

/*
 * The admin link is /admin/<queue id>#<key>. The key is checked once and then remembered in this
 * browser, so the link also works without the # part here.
 *
 * status is 'checking', 'ok', 'denied', 'missing' (no such queue) or 'offline'.
 */
export function useAdminKey(queueId) {
  const { hash } = useLocation();
  const [result, setResult] = useState({ status: 'checking', key: null });

  useEffect(() => {
    let stopped = false;
    let timer;

    async function check() {
      const key = hash.slice(1) || loadAdminKey(queueId);
      let status = 'denied';
      if (key) {
        try {
          await checkAdminKey(queueId, key);
          saveAdminKey(queueId, key);
          status = 'ok';
        } catch (error) {
          if (error.status === 404) status = 'missing';
          else if (error.status !== 403) status = 'offline';
        }
      }
      if (stopped) return;
      setResult({ status, key });
      if (status === 'offline') timer = setTimeout(check, TRY_AGAIN_AFTER);
    }

    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [queueId, hash]);

  return result;
}
