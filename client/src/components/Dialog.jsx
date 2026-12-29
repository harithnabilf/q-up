import { useLayoutEffect, useRef } from 'react';

// The browser's own dialog. Escape closes it, and focus moves in and back by itself.
export default function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  const pressedOutside = useRef(false);

  // A layout effect closes the dialog while it is still on the page. Only then can the browser
  // give the focus back to the button that opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Only the dark area around the content is the dialog element itself. The press has to start
      // there too: someone who selects text in a field may let go of the mouse outside.
      onPointerDown={(event) => {
        pressedOutside.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-content">
        <h2 id="dialog-title">{title}</h2>
        {children}
        <button className="dialog-close" onClick={onClose} aria-label="Close">
          &times;
        </button>
      </div>
    </dialog>
  );
}
