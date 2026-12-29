import { useEffect, useState } from 'react';

const STAY = 1000;

// Shown while the page rests. The tap that wakes the page is often a tap on a button. If the note
// went away at that very moment, the page would move and the finger would land on another button.
export default function IdleNote({ idle, children }) {
  const [visible, setVisible] = useState(idle);

  useEffect(() => {
    if (idle) return setVisible(true);
    const timer = setTimeout(() => setVisible(false), STAY);
    return () => clearTimeout(timer);
  }, [idle]);

  if (!visible) return null;
  return (
    <p className="hint" role="status">
      {children}
    </p>
  );
}
