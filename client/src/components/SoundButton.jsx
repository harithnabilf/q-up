import { useSyncExternalStore } from 'react';
import { isSoundOn, ring, subscribeToSound } from '../lib/sound.js';

// Only shown while the browser still blocks the sound. Tapping it rings the bell once.
export default function SoundButton() {
  const soundOn = useSyncExternalStore(subscribeToSound, isSoundOn);
  if (soundOn) return null;
  return (
    <button className="btn btn-primary" onClick={ring}>
      Turn on sound
    </button>
  );
}
