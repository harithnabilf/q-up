// Phones block sound until the user taps the page. Playing the bell once without volume during a
// tap unlocks this one audio element, and after that it can ring at any time.
const bell = new Audio('/notification.mp3');
const listeners = new Set();
let unlocked = false;

export const isSoundOn = () => unlocked;

export function subscribeToSound(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setUnlocked() {
  unlocked = true;
  listeners.forEach((listener) => listener());
}

export async function unlockSound() {
  if (unlocked || !bell.paused) return;
  bell.muted = true;
  try {
    await bell.play();
    // If the customer was called at this very moment, the bell is ringing now. Let it ring.
    if (bell.muted) {
      bell.pause();
      bell.currentTime = 0;
    }
    setUnlocked();
  } catch {
    // Still blocked. The ticket page shows a button for it.
  } finally {
    bell.muted = false;
  }
}

// Returns whether the bell could be heard.
export async function ring() {
  navigator.vibrate?.([300, 150, 300]);
  bell.muted = false;
  bell.currentTime = 0;
  try {
    await bell.play();
    setUnlocked();
    return true;
  } catch {
    return false; // the browser did not allow the sound
  }
}
