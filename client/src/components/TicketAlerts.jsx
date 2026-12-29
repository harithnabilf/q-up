import { useSyncExternalStore } from 'react';
import { useNotifications } from '../hooks/useNotifications.js';
import { isSoundOn, ring, subscribeToSound } from '../lib/sound.js';

const NOTIFICATION_HINTS = {
  unsupported: 'Please keep this page open, it rings when it is your turn.',
  off: 'Please keep this page open, it rings when it is your turn.',
  busy: 'Turning on notifications...',
  on: 'Notifications are on. This page also rings when it is your turn.',
  denied:
    'Notifications are blocked in your browser settings. Please keep this page open, it rings when it is your turn.',
  failed: 'Notifications did not work on this phone. Please keep this page open instead.',
};

// How the customer hears that it is their turn: sound on this page, and a push notification.
export default function TicketAlerts({ queueId, ticketToken }) {
  const soundOn = useSyncExternalStore(subscribeToSound, isSoundOn);
  const { state, turnOn } = useNotifications(queueId, ticketToken);

  return (
    <div className="ticket-alerts">
      {!soundOn && (
        <button className="btn btn-primary" onClick={ring}>
          Turn on sound
        </button>
      )}
      {(state === 'off' || state === 'busy') && (
        <button className="btn btn-secondary" onClick={turnOn} disabled={state === 'busy'}>
          Turn on notifications
        </button>
      )}
      <p className="hint" role="status">
        {NOTIFICATION_HINTS[state]}
      </p>
    </div>
  );
}
