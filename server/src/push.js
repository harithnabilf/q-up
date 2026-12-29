import { generateVAPIDKeys, sendNotification } from 'web-push';

// Push services want a way to reach the people behind the app.
const CONTACT_URL = 'https://github.com/harithnabilf/q-up';

export function createPush({ database, queues, send = sendNotification }) {
  let loading = null;

  async function loadKeys() {
    const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
    if (publicKey && privateKey) return { publicKey, privateKey };

    // No keys in the settings: make a pair once and keep it in the database.
    // $setOnInsert keeps the first pair if two servers start at the same moment.
    const settings = (await database.get()).collection('settings');
    const upsert = () =>
      settings.findOneAndUpdate(
        { _id: 'vapid' },
        { $setOnInsert: generateVAPIDKeys() },
        { upsert: true, returnDocument: 'after' },
      );
    return upsert().catch((error) => {
      if (error.code === 11000) return upsert(); // the other server was first, read its pair
      throw error;
    });
  }

  function getKeys() {
    loading ??= loadKeys().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  return {
    async publicKey() {
      return (await getKeys()).publicKey;
    },

    // Tells the customer who is being served now that it is their turn.
    // Never throws: a push that fails must not get in the way of the merchant.
    async notifyCurrent(queue) {
      const ticket = queue.currentlyServing;
      if (!ticket?.subscription) return;

      const number = `#${String(ticket.number).padStart(3, '0')}`;
      const payload = JSON.stringify({
        title: "It's your turn!",
        body: `${queue.name}: number ${number} is being called now.`,
        url: `/queue/${queue._id}/ticket`,
      });

      try {
        const { publicKey, privateKey } = await getKeys();
        await send(ticket.subscription, payload, {
          vapidDetails: { subject: CONTACT_URL, publicKey, privateKey },
          TTL: 600,
          urgency: 'high',
          timeout: 5_000,
        });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await queues.dropSubscription(queue._id, ticket.id).catch(() => {});
        } else {
          console.error('Could not send a push notification:', error.message);
        }
      }
    },
  };
}
