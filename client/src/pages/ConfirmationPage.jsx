import { useState } from 'react';
import { useParams } from 'react-router';
import CopyLink from '../components/CopyLink.jsx';
import { DownloadIcon } from '../components/Icons.jsx';
import QueueGate from '../components/QueueGate.jsx';
import { useQueue } from '../hooks/useQueue.js';
import { adminLink, joinLink } from '../lib/links.js';
import { downloadPoster } from '../lib/qrPoster.js';
import { loadAdminKey } from '../lib/storage.js';

export default function ConfirmationPage() {
  const { queueId } = useParams();
  const { queue, problem } = useQueue(queueId, { live: false });
  const [error, setError] = useState('');

  if (!queue) return <QueueGate problem={problem} />;

  const key = loadAdminKey(queueId);

  async function handleDownload() {
    setError('');
    try {
      await downloadPoster(queue, joinLink(queueId));
    } catch (failure) {
      console.warn(failure);
      setError('The QR code could not be made. Please try again.');
    }
  }

  return (
    <div className="content-wrapper">
      <img src="/logo192.png" alt="Q-Up" className="logo" width="96" height="96" />
      <h1>Done! Your queue is ready.</h1>
      <h2 className="queue-name">"{queue.name}"</h2>

      {key ? (
        <section className="confirmation-section">
          <a
            href={adminLink(queueId, key)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            Admin Dashboard
          </a>
          <p className="hint">
            <strong>Save this admin link now.</strong> It is the only way to manage the queue from
            another browser or phone. Do not share it with customers.
          </p>
          <CopyLink label="Admin link" link={adminLink(queueId, key)} />
        </section>
      ) : (
        <p>The admin link is only shown in the browser that made this queue.</p>
      )}

      <section className="confirmation-section">
        <button className="btn btn-secondary btn-with-icon" onClick={handleDownload}>
          <DownloadIcon />
          Download QR Code
        </button>
        <p className="hint">Print it and put it where your customers can scan it.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      <a href={joinLink(queueId)} target="_blank" rel="noopener noreferrer" className="text-link">
        Try it as a customer
      </a>
    </div>
  );
}
