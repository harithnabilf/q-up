import { useRef, useState } from 'react';

export default function CopyLink({ label, link }) {
  const field = useRef(null);
  const [note, setNote] = useState('');

  async function copy() {
    field.current.select();
    try {
      await navigator.clipboard.writeText(link);
      setNote('Copied.');
    } catch {
      setNote('Copying is blocked here. The link is selected, please copy it yourself.');
    }
  }

  return (
    <div className="copy-link">
      <div className="copy-link-row">
        <input
          ref={field}
          className="input-field"
          aria-label={label}
          value={link}
          readOnly
          onFocus={(event) => event.target.select()}
        />
        <button className="btn btn-secondary" onClick={copy}>
          Copy
        </button>
      </div>
      <p className="hint" role="status">
        {note}
      </p>
    </div>
  );
}
