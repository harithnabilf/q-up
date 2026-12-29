import Message from './Message.jsx';

// What to show while there is no queue yet.
export default function QueueGate({ problem }) {
  if (problem === 'missing') {
    return (
      <Message
        title="Queue not found."
        text="Please check the link, or scan the QR code again."
      />
    );
  }
  if (problem === 'offline') {
    return (
      <Message
        title="No connection."
        text="The server cannot be reached right now. This page keeps trying."
      />
    );
  }
  return (
    <div className="content-wrapper" role="status">
      <div className="spinner" />
      <p>Loading queue...</p>
    </div>
  );
}
