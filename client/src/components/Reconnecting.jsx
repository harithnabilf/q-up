import { useEffect, useState } from 'react';

const PATIENCE = 4000;

// A short interruption is normal and not worth a message.
export default function Reconnecting({ problem }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!problem) return setVisible(false);
    const timer = setTimeout(() => setVisible(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [problem]);

  return (
    <div role="status" className="reconnecting-area">
      {visible && <span className="reconnecting">Reconnecting...</span>}
    </div>
  );
}
