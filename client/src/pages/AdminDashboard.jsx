import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import ActionButton from '../components/ActionButton.jsx';
import CallNextButton from '../components/CallNextButton.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { SettingsIcon } from '../components/Icons.jsx';
import IdleNote from '../components/IdleNote.jsx';
import Message from '../components/Message.jsx';
import QueueGate from '../components/QueueGate.jsx';
import Reconnecting from '../components/Reconnecting.jsx';
import SettingsDialog from '../components/SettingsDialog.jsx';
import TicketDialog from '../components/TicketDialog.jsx';
import { useAdminKey } from '../hooks/useAdminKey.js';
import { useQueue } from '../hooks/useQueue.js';
import { merchantActions } from '../lib/api.js';
import { formatTicket } from '../lib/format.js';

export default function AdminDashboard() {
  const { queueId } = useParams();
  const { status, key } = useAdminKey(queueId);

  if (status === 'denied') {
    return (
      <Message
        title="This link does not have permission."
        text="Only the full admin link can manage this queue. It was shown when the queue was made, and it ends with a # and a long code."
      />
    );
  }
  if (status !== 'ok') return <QueueGate problem={status} />;
  return <Dashboard queueId={queueId} adminKey={key} />;
}

function Dashboard({ queueId, adminKey }) {
  const { queue, problem, idle, accept } = useQueue(queueId, { sleepWhenHidden: true });
  const actions = useMemo(() => merchantActions(queueId, adminKey), [queueId, adminKey]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [dialog, setDialog] = useState(null); // null, 'settings', 'new-day' or { ticketId }
  const waitingListTitle = useRef(null);

  const version = queue?.version;
  const openTicket = queue?.waiting.find((ticket) => ticket.id === dialog?.ticketId);

  // A brand new queue starts with the settings open.
  useEffect(() => {
    if (version === 1) setDialog('settings');
  }, [version]);

  // The ticket was called or removed, so its dialog closes. Its button in the list is gone too and
  // the keyboard focus would jump to the top of the page. Move it to the list instead.
  useEffect(() => {
    if (!dialog?.ticketId || openTicket) return;
    setDialog(null);
    waitingListTitle.current.focus({ preventScroll: true });
  }, [dialog, openTicket]);

  if (!queue) return <QueueGate problem={problem} />;

  // After a lost answer nobody knows if the change was made. As soon as something newer is on the
  // screen, the merchant can see it, and the message would only be confusing.
  const outdated = failure?.status === 0 && failure.seenVersion < queue.version;
  const error = failure && !outdated ? failure.message : '';

  // Runs one action and shows the result. Returns whether it worked.
  async function run(action) {
    setBusy(true);
    setFailure(null);
    try {
      accept(await action());
      return true;
    } catch (reason) {
      if (reason.queue) accept(reason.queue); // someone else was faster, show what is true now
      const { status, message } = reason;
      setFailure({ status, message, seenVersion: queue.version });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function startNewDay() {
    accept(await actions.startNewDay());
    switchDialog(null);
  }

  // A message about one dialog must not show up in the next one, or on the page behind it.
  function switchDialog(next) {
    setFailure(null);
    setDialog(next);
  }

  const closeDialog = () => switchDialog(null);

  const serving = queue.currentlyServing;
  const next = queue.waiting[0];

  return (
    <div className="content-wrapper dashboard">
      <header className="dashboard-header">
        <h1 className="queue-name">"{queue.name}"</h1>
        <button
          className="btn-icon-link"
          onClick={() => switchDialog('settings')}
          aria-label="Open settings"
        >
          <SettingsIcon />
        </button>
      </header>

      <Reconnecting problem={problem} />
      <IdleNote idle={idle}>
        Nothing has changed for half an hour, so this page now looks for changes every 30 seconds.
        Tap anywhere to see them at once again.
      </IdleNote>

      <section className="dashboard-section">
        <h2>Currently Serving</h2>
        <div className="serving-box" aria-live="polite">
          <span className="serving-number">{serving ? formatTicket(serving.number) : '---'}</span>
          {serving?.calls > 1 && <span className="hint">Called {serving.calls} times</span>}
        </div>
        <CallNextButton
          next={next}
          busy={busy}
          onCall={(number) => run(() => actions.callNext(number))}
        />
        <div className="btn-row">
          <ActionButton
            className="btn-secondary"
            blocked={!serving || busy}
            onClick={() => run(() => actions.callAgain(serving.number))}
          >
            Call Again
          </ActionButton>
          <ActionButton
            className="btn-secondary"
            blocked={!serving || busy}
            onClick={() => run(() => actions.done(serving.number))}
          >
            Done
          </ActionButton>
        </div>
        {error && !dialog && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="dashboard-section">
        <h2 ref={waitingListTitle} tabIndex={-1}>
          Waiting List{next && ` (${queue.waiting.length})`}
        </h2>
        {next ? (
          <div className="waiting-grid">
            {queue.waiting.map(({ id, number }) => (
              <button
                key={id}
                className="waiting-ticket"
                aria-label={`Ticket ${number}`}
                onClick={() => switchDialog({ ticketId: id })}
              >
                {String(number).padStart(3, '0')}
              </button>
            ))}
          </div>
        ) : (
          <p>The queue is empty.</p>
        )}
      </section>

      {openTicket && (
        <TicketDialog
          ticket={openTicket}
          queue={queue}
          actions={actions}
          run={run}
          busy={busy}
          error={error}
          onClose={closeDialog}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog
          queue={queue}
          adminKey={adminKey}
          onSave={(settings) => run(() => actions.saveSettings(settings))}
          onNewDay={() => switchDialog('new-day')}
          busy={busy}
          error={error}
          onClose={closeDialog}
        />
      )}
      {dialog === 'new-day' && (
        <ConfirmDialog
          title="Start a new day?"
          text={`${stillWaiting(queue.waiting.length)} The next customer gets number 1.`}
          cancel="Cancel"
          confirm="Clear and start again"
          onConfirm={startNewDay}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}

function stillWaiting(count) {
  if (count === 0) return 'Nobody is waiting.';
  return `${count === 1 ? '1 person is' : `${count} people are`} still waiting and will lose their place.`;
}
