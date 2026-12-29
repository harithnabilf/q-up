import { useLayoutEffect, useState } from 'react';
import { formatTicket } from '../lib/format.js';
import ActionButton from './ActionButton.jsx';

const REST = 1000;

// The button rests for a moment whenever the number on it changes. Without this, the second click
// of a double click would land on the next number and call that customer too. The same goes for a
// colleague who presses the button at the same moment.
export default function CallNextButton({ next, busy, onCall }) {
  const number = next?.number;
  const [resting, setResting] = useState(false);

  useLayoutEffect(() => {
    setResting(true);
    const timer = setTimeout(() => setResting(false), REST);
    return () => clearTimeout(timer);
  }, [number]);

  return (
    <ActionButton
      className="btn-primary btn-large"
      blocked={!next || busy || resting}
      onClick={() => onCall(number)}
    >
      {next ? `Call Next (${formatTicket(number)})` : 'Call Next'}
    </ActionButton>
  );
}
