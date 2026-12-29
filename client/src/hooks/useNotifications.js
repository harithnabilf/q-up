import { useEffect, useState } from 'react';
import { pushSupported, turnOnPush } from '../lib/push.js';

// state is 'unsupported', 'off', 'busy', 'on', 'denied' or 'failed'.
export function useNotifications(queueId, ticketToken) {
  const [state, setState] = useState(() => {
    if (!pushSupported()) return 'unsupported';
    return Notification.permission === 'denied' ? 'denied' : 'off';
  });

  async function turnOn() {
    setState('busy');
    try {
      const permission = await turnOnPush(queueId, ticketToken);
      setState({ granted: 'on', denied: 'denied', default: 'off' }[permission]);
    } catch (error) {
      console.warn('Could not turn on notifications:', error);
      setState('failed');
    }
  }

  useEffect(() => {
    // Someone who said yes before does not have to be asked again.
    if (pushSupported() && Notification.permission === 'granted') turnOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { state, turnOn };
}
