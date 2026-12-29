// For buttons that are blocked for a moment while a request runs. A button with `disabled` loses
// the keyboard focus, so this one only looks and acts disabled.
export default function ActionButton({ blocked, onClick, className, children }) {
  return (
    <button
      className={`btn ${className}`}
      aria-disabled={blocked}
      onClick={() => !blocked && onClick()}
    >
      {children}
    </button>
  );
}
