import { formatTicket } from '../lib/format.js';

// The big circle: red while waiting, green when it is your turn, grey when the ticket is over.
// The pulse starts again whenever `pulse` changes, so a second call is easy to see.
export default function StatusCircle({ tone, number, title, pulse, children }) {
  return (
    <div className={`circle circle-${tone}`}>
      <div key={pulse} className="circle-halo" />
      <span className="circle-number">{formatTicket(number)}</span>
      <h1 className="circle-title" aria-live="polite">
        {title}
      </h1>
      {children}
    </div>
  );
}
