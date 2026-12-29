import { useState } from 'react';
import Dialog from './Dialog.jsx';

export default function LeaveDialog({ onLeave, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function leave() {
    setBusy(true);
    setError('');
    try {
      await onLeave();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Leave the queue?" onClose={onClose}>
      <p>You will lose your place.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-group">
        <button className="btn btn-primary" onClick={onClose}>
          Stay
        </button>
        <button className="btn btn-secondary" onClick={leave} disabled={busy}>
          {busy ? 'Leaving...' : 'Leave'}
        </button>
      </div>
    </Dialog>
  );
}
