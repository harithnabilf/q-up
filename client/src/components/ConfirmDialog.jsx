import { useState } from 'react';
import Dialog from './Dialog.jsx';

// Asks before something that cannot be undone. onConfirm may fail, then the reason is shown here.
export default function ConfirmDialog({ title, text, cancel, confirm, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleConfirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-group">
        <button className="btn btn-primary" onClick={onClose}>
          {cancel}
        </button>
        <button className="btn btn-secondary" onClick={handleConfirm} disabled={busy}>
          {confirm}
        </button>
      </div>
    </Dialog>
  );
}
