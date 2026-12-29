import { formatTicket } from '../lib/format.js';
import ActionButton from './ActionButton.jsx';
import Dialog from './Dialog.jsx';

const STEP = 5;

export default function TicketDialog({ ticket, queue, actions, run, busy, error, onClose }) {
  const { number, adjustMinutes } = ticket;
  const minutes = Math.max(0, queue.minutesPerTicket + adjustMinutes);

  async function runAndClose(action) {
    if (await run(action)) onClose();
  }

  // Not disabled while busy: the server adds the steps up, so tapping quickly is fine.
  const adjust = (step) => run(() => actions.adjustTime(number, step));

  return (
    <Dialog title={formatTicket(number)} onClose={onClose}>
      {queue.minutesPerTicket > 0 && (
        <div className="form-group">
          <strong>Adjust Time</strong>
          <div className="time-adjuster">
            <button
              className="adjust-btn"
              onClick={() => adjust(-STEP)}
              aria-label={`${STEP} minutes less`}
            >
              &minus;
            </button>
            <span aria-live="polite">{minutes} min</span>
            <button
              className="adjust-btn"
              onClick={() => adjust(STEP)}
              aria-label={`${STEP} minutes more`}
            >
              +
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-group">
        <ActionButton
          className="btn-primary"
          blocked={busy}
          onClick={() => runAndClose(() => actions.call(number))}
        >
          Call
        </ActionButton>
        <ActionButton
          className="btn-secondary"
          blocked={busy}
          onClick={() => runAndClose(() => actions.remove(number))}
        >
          Remove
        </ActionButton>
      </div>
    </Dialog>
  );
}
