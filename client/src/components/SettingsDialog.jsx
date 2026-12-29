import { useState } from 'react';
import { Link } from 'react-router';
import { adminLink } from '../lib/links.js';
import CopyLink from './CopyLink.jsx';
import Dialog from './Dialog.jsx';

export default function SettingsDialog({ queue, adminKey, onSave, busy, error, onClose }) {
  // The values from when the dialog was opened. People may join while the merchant is typing, so
  // the fields do not follow the queue, and only a field that was really changed is saved.
  const [before] = useState({
    minutes: String(queue.minutesPerTicket),
    next: String(queue.nextTicket),
  });
  const [minutes, setMinutes] = useState(before.minutes);
  const [next, setNext] = useState(before.next);

  const startsOver = next !== before.next && next !== '' && Number(next) < queue.nextTicket;

  async function handleSubmit(event) {
    event.preventDefault();
    const settings = {};
    if (minutes !== before.minutes) settings.minutesPerTicket = Number(minutes);
    if (next !== before.next) settings.nextTicket = Number(next);
    const nothingChanged = Object.keys(settings).length === 0;
    if (nothingChanged || (await onSave(settings))) onClose();
  }

  return (
    <Dialog title="Settings" onClose={onClose}>
      <form className="settings-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="minutes">Minutes Per Customer</label>
          <p className="hint" id="minutes-hint">
            Used to show customers how long they wait. Use 0 to hide the waiting time.
          </p>
          <input
            id="minutes"
            className="input-field"
            type="number"
            inputMode="numeric"
            min="0"
            max="240"
            required
            aria-describedby="minutes-hint"
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </div>
        <div className="form-group">
          <label htmlFor="next">Next Ticket Number</label>
          <p className="hint" id="next-hint">
            The next customer who joins gets this number.
          </p>
          <input
            id="next"
            className="input-field"
            type="number"
            inputMode="numeric"
            min="1"
            max="999999"
            required
            aria-describedby="next-hint"
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
          {startsOver && (
            <p className="hint">
              A lower number starts over, for example for a new day. The number being served is
              cleared.
            </p>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy}>
          Save
        </button>
      </form>
      <div className="form-group">
        <strong>Admin Link</strong>
        <CopyLink label="Admin link" link={adminLink(queue.id, adminKey)} />
        <Link to={`/${queue.id}/confirmation`} className="text-link">
          QR code page
        </Link>
      </div>
    </Dialog>
  );
}
