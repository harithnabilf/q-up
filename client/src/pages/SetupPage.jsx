import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createQueue } from '../lib/api.js';
import { saveAdminKey } from '../lib/storage.js';

export default function SetupPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { queue, adminKey } = await createQueue(name);
      saveAdminKey(queue.id, adminKey);
      navigate(`/${queue.id}/confirmation`);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return (
    <form className="content-wrapper" onSubmit={handleSubmit}>
      <img src="/logo192.png" alt="Q-Up" className="logo" width="96" height="96" />
      <h1>Create Queue</h1>
      <p>Enter a name for your queue. Everyone who joins can see it.</p>
      <input
        className="input-field"
        aria-label="Queue name"
        placeholder="Queue name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={60}
        autoComplete="off"
        disabled={busy}
      />
      <button className="btn btn-primary" disabled={!name.trim() || busy}>
        {busy ? 'Creating...' : 'Create'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
