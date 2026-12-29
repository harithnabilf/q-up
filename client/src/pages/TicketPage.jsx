import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { LocationIcon } from '../components/Icons.jsx';
import LeaveDialog from '../components/LeaveDialog.jsx';
import QueueGate from '../components/QueueGate.jsx';
import Reconnecting from '../components/Reconnecting.jsx';
import StatusCircle from '../components/StatusCircle.jsx';
import TicketAlerts from '../components/TicketAlerts.jsx';
import { useNow } from '../hooks/useNow.js';
import { useQueue } from '../hooks/useQueue.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { leaveQueue } from '../lib/api.js';
import { formatTicket, formatWait, ordinal } from '../lib/format.js';
import { isActive, ticketStatus } from '../lib/queueState.js';
import { ring } from '../lib/sound.js';
import { forgetTicket, loadTicket, saveTicket } from '../lib/storage.js';
import { secondsToWait } from '../lib/waitTime.js';

// What to say when a ticket is over.
const ENDINGS = {
  done: { title: 'All done', text: () => 'Thank you for waiting.' },
  passed: {
    title: 'Your turn has passed',
    text: (number) =>
      `${number} was called and the queue has moved on. If you missed it, please ask the staff or join again.`,
  },
  removed: {
    title: 'Ticket removed',
    text: (number) =>
      `The staff took ${number} out of the queue. If this was a mistake, you can join again.`,
  },
  left: { title: 'You left the queue', text: () => 'You can join again at any time.' },
  gone: {
    title: 'This ticket is over',
    text: (number) => `${number} is no longer in the queue. You can join again.`,
  },
};

export default function TicketPage() {
  const { queueId } = useParams();
  const [ticket] = useState(() => loadTicket(queueId));
  if (!ticket?.id) return <Navigate to={`/queue/${queueId}`} replace />;
  return <Ticket queueId={queueId} ticket={ticket} />;
}

function Ticket({ queueId, ticket }) {
  const navigate = useNavigate();
  const [over, setOver] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { queue, problem, accept } = useQueue(queueId, { live: !over });

  const state = queue && ticketStatus(queue, ticket.id);
  const active = Boolean(state && isActive(state));
  const waiting = state?.status === 'waiting';
  const calls = state?.status === 'called' ? state.calls : 0;
  const now = useNow(waiting && queue.minutesPerTicket > 0);

  useWakeLock(waiting);

  // A ticket that is over does not need the live connection any more.
  useEffect(() => {
    if (queue) setOver(!active);
  }, [queue, active]);

  // Ring once for every call. What was heard is saved, so a refresh does not ring again.
  useEffect(() => {
    const saved = loadTicket(queueId);
    if (calls === 0 || saved?.heardCalls === calls) return;
    saveTicket(queueId, { ...ticket, heardCalls: calls });
    ring();
  }, [calls, queueId, ticket]);

  const number = formatTicket(ticket.number);
  const pageTitle =
    (calls > 0 && `Your turn! ${number}`) ||
    (waiting && `${ordinal(state.position)} in the queue`) ||
    'Q-Up';
  useEffect(() => {
    document.title = pageTitle;
    return () => {
      document.title = 'Q-Up';
    };
  }, [pageTitle]);

  if (!queue) return <QueueGate problem={problem} />;

  function joinAgain() {
    forgetTicket(queueId);
    navigate(`/queue/${queueId}`, { replace: true });
  }

  async function leave() {
    try {
      await leaveQueue(queueId, ticket.token);
    } catch (error) {
      // Just called, or already removed. Show that instead of leaving.
      if (!error.queue) throw error;
      setLeaving(false);
      accept(error.queue);
      return;
    }
    forgetTicket(queueId);
    navigate(`/queue/${queueId}`, { replace: true, state: { left: true } });
  }

  const ending = ENDINGS[state.status];

  return (
    <div className="content-wrapper">
      <div className="ticket-header">
        <LocationIcon />
        <span className="queue-name">{queue.name}</span>
      </div>

      <StatusCircle
        tone={(waiting && 'waiting') || (calls > 0 && 'ready') || 'over'}
        number={ticket.number}
        title={
          (waiting && `You are ${ordinal(state.position)} in the queue`) ||
          (calls > 0 && 'It is your turn now!') ||
          ending.title
        }
        pulse={calls}
      >
        {waiting && <WaitTime seconds={secondsToWait(queue, state.position, now)} />}
        {calls > 1 && <span className="circle-note">Called {calls} times</span>}
      </StatusCircle>

      <Reconnecting problem={problem} />

      {waiting && (
        <>
          <TicketAlerts queueId={queueId} ticketToken={ticket.token} />
          <button className="text-link" onClick={() => setLeaving(true)}>
            Leave queue
          </button>
        </>
      )}
      {calls > 0 && <p>Please go to the counter.</p>}
      {ending && (
        <>
          <p>{ending.text(number)}</p>
          <button className="btn btn-primary" onClick={joinAgain}>
            Join again
          </button>
        </>
      )}

      {leaving && waiting && <LeaveDialog onLeave={leave} onClose={() => setLeaving(false)} />}
    </div>
  );
}

function WaitTime({ seconds }) {
  if (seconds === null) return null;
  if (seconds === 0) return <span className="wait-time">Any moment now</span>;
  return (
    <div>
      <div className="circle-note">Waiting time is</div>
      <div className="wait-time" role="timer">
        ≈{formatWait(seconds)}
      </div>
    </div>
  );
}
