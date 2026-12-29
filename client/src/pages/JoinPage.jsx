import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import QueueGate from '../components/QueueGate.jsx';
import { useQueue } from '../hooks/useQueue.js';
import { joinQueue } from '../lib/api.js';
import { isActive, ticketStatus } from '../lib/queueState.js';
import { loadTicket, newToken, saveTicket } from '../lib/storage.js';

export default function JoinPage() {
  const { queueId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [justLeft] = useState(location.state?.left);
  const { queue, problem, accept } = useQueue(queueId, { live: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The browser remembers the state of an address, so "You have left" would come back on refresh.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  if (!queue) return <QueueGate problem={problem} />;

  const ticketPage = `/queue/${queueId}/ticket`;
  const saved = loadTicket(queueId);

  // Someone who scans the code again gets the ticket they already have.
  if (saved?.id && isActive(ticketStatus(queue, saved.id))) {
    return <Navigate to={ticketPage} replace />;
  }

  async function handleJoin() {
    // Look again: another tab of this browser may have joined after this page was drawn.
    const current = loadTicket(queueId);
    if (current?.id && current.id !== saved?.id) return navigate(ticketPage, { replace: true });

    setBusy(true);
    setError('');
    // The token is saved before asking. If the answer gets lost, trying again with the same token
    // gives the same ticket and not a second one.
    const token = current && !current.id ? current.token : newToken();
    saveTicket(queueId, { token });
    try {
      const { ticket, queue: joinedQueue } = await joinQueue(queueId, token);
      saveTicket(queueId, { ...ticket, token });
      accept(joinedQueue);
      navigate(ticketPage, { replace: true });
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  const count = queue.waiting.length;

  return (
    <div className="content-wrapper">
      {justLeft && <p role="status">You have left the queue.</p>}
      <h1 className="join-title">You are joining the "{queue.name}" queue.</h1>
      <p>
        {count === 0 && 'Nobody is waiting.'}
        {count === 1 && '1 person is waiting.'}
        {count > 1 && `${count} people are waiting.`}
      </p>
      <button className="btn btn-primary" onClick={handleJoin} disabled={busy}>
        {busy ? 'Joining...' : 'Join'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">Please turn up your volume. Your phone rings when it is your turn.</p>
    </div>
  );
}
