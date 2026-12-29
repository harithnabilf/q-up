// Only for push notifications. It does not cache anything.

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/logo192.png',
      vibrate: [300, 150, 300],
      // A second call replaces the first notification, and makes a sound again.
      tag: url,
      renotify: true,
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(showPage(event.notification.data.url));
});

// Goes back to the ticket if it is still open somewhere, and opens it if not. A page is listed here
// with the address it was first opened with. After scanning the code that is the join page.
async function showPage(path) {
  const addresses = [path, path.replace(/\/ticket$/, '')];
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = pages.find((page) => addresses.includes(new URL(page.url).pathname));
  return open ? open.focus() : self.clients.openWindow(path);
}
