import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import ActionButton from '../components/ActionButton.jsx';
import CallNextButton from '../components/CallNextButton.jsx';
import { SettingsIcon } from '../components/Icons.jsx';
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
  const { queue, problem, accept } = useQueue(queueId, { sleepWhenHidden: true });
  const actions = useMemo(() => merchantActions(queueId, adminKey), [queueId, adminKey]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [showSettings, setShowSettings] = useState(null); // null: the queue is not loaded yet

  // A brand new queue starts with the settings open. This is decided once, so the dialog does not
  // close by itself when the first customer joins.
  useEffect(() => {
    if (queue) setShowSettings((show) => show ?? queue.version === 1);
  }, [queue]);

  if (!queue) return <QueueGate problem={problem} />;

  // Runs one action and shows the result. Returns whether it worked.
  async function run(action) {
    setBusy(true);
    setError('');
    try {
      accept(await action());
      return true;
    } catch (failure) {
      if (failure.queue) accept(failure.queue); // someone else was faster, show what is true now
      setError(failure.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openDialog(open) {
    setError('');
    open();
  }

  const serving = queue.currentlyServing;
  const next = queue.waiting[0];
  const openTicket = queue.waiting.find((ticket) => ticket.id === openId);
  const dialogOpen = showSettings || Boolean(openTicket);

  return (
    <div className="content-wrapper dashboard">
      <header className="dashboard-header">
        <h1 className="queue-name">"{queue.name}"</h1>
        <button
          className="btn-icon-link"
          onClick={() => openDialog(() => setShowSettings(true))}
          aria-label="Open settings"
        >
          <SettingsIcon />
        </button>
      </header>

      <Reconnecting problem={problem} />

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
        {error && !dialogOpen && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="dashboard-section">
        <h2>Waiting List{next && ` (${queue.waiting.length})`}</h2>
        {next ? (
          <div className="waiting-grid">
            {queue.waiting.map(({ id, number }) => (
              <button
                key={id}
                className="waiting-ticket"
                aria-label={`Ticket ${number}`}
                onClick={() => openDialog(() => setOpenId(id))}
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
          onClose={() => setOpenId(null)}
        />
      )}
      {showSettings && (
        <SettingsDialog
          queue={queue}
          adminKey={adminKey}
          onSave={(settings) => run(() => actions.saveSettings(settings))}
          busy={busy}
          error={error}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
