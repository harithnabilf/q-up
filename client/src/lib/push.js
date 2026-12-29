import { getPushKey, savePushSubscription } from './api.js';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function subscribe(registration, publicKey) {
  const options = { userVisibleOnly: true, applicationServerKey: publicKey };
  try {
    return await registration.pushManager.subscribe(options);
  } catch (error) {
    // An old subscription that was made with another key has to go first.
    const old = await registration.pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return registration.pushManager.subscribe(options);
  }
}

// Asks for permission and sends this phone's push address to the server.
// Returns 'granted', 'denied' or 'default' (the question was closed without an answer).
export async function turnOnPush(queueId, ticketToken) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;

  await navigator.serviceWorker.register('/service-worker.js');
  const registration = await navigator.serviceWorker.ready;
  const subscription = await subscribe(registration, await getPushKey());
  await savePushSubscription(queueId, ticketToken, subscription);
  return permission;
}
