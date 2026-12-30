# Q-Up

A virtual queue for small shops, clinics and counters. Customers scan a QR code, get a ticket number and watch their place in the queue on their own phone.

**Silver Medal, Pertandingan Inovasi Antara Asasi Malaysia (PITRAM) 2026**

<p>
  <img src="docs/images/ticket.png" width="32%" alt="A customer's phone: number 15, third in the queue, about nine minutes to wait" />
  <img src="docs/images/admin.png" width="32%" alt="The merchant's dashboard: number 12 is being served, nine numbers are waiting" />
  <img src="docs/images/called.png" width="32%" alt="The customer's phone turns green: it is your turn now" />
</p>

Live: **https://qupmy.vercel.app**

## What it does

For customers:

- Scan the QR code and tap Join. There is no app to install and no account to make.
- See your place in the queue and about how long it will take.
- When it is your turn, the page rings, vibrates (on phones that support it) and turns green.
- Turn on notifications to be told even when the page is closed.
- Close the page, refresh it or scan the code again: you keep the same ticket.
- Leave the queue if you change your mind.

For the merchant:

- Make a queue, then download a page with the QR code to print.
- Call the next number, call it again, or mark it as done.
- Tap any waiting number to call it or remove it.
- Set the minutes per customer to show a waiting time. After that you can also change the time of one waiting number.
- Set the next ticket number, or start a new day: this clears the waiting list and begins again at number 1.

Making a queue gives you a private admin link. Anyone with that link can manage the queue, and it cannot be recovered when it is lost, so save it.

On an iPhone, keep the page open so it can ring. Safari on the iPhone does not support notifications for a normal web page.

## How it works

The client is a React app. The backend is an Express server with Socket.IO, and it stores the queues in MongoDB. Both run from one Vercel project on the same address.

- **All changes go over HTTP. Socket.IO only sends updates.** Every change gives the queue a higher version number, and the browser ignores anything older than what it already has.
- **Two people can never get the same number.** Joining is one atomic update in MongoDB, not a read followed by a write. The browser also sends a random ticket token, so trying again gives the same ticket and not a second one.
- **Nobody is skipped by a double click.** "Call next" sends the number the merchant saw. If that number is no longer first in line, the server changes nothing and sends back the current queue.
- **Lost connections are normal.** Phones sleep, Wi-Fi drops, and Vercel closes every connection after five minutes. The page reconnects by itself and gets the current queue each time. It also asks again when it becomes visible, when the network is back, and every two minutes.
- **Quiet pages let the server rest.** An open connection keeps the server running, and that uses up the free plan. When nothing has changed for half an hour (an hour on a customer's ticket), the page closes its connection and only asks every 30 seconds. A tap or a change in the queue connects it again.
- **More than one server.** Vercel can run several copies of the backend at once. Each copy that has visitors listens to a MongoDB change stream, so a change made on one copy reaches the customers on all of them.
- **Waiting time comes from the server's clock.** It is the same after a refresh and on a phone with a wrong clock. It is an estimate based on the minutes the merchant set.
- **Private things stay private.** The admin key and the ticket tokens are only stored as hashes. Customers only receive numbers, never tokens or push addresses.
- **There are limits.** Up to 300 people can wait in one queue. One network address can join the same queue 120 times a minute at most, so a prank cannot fill it in a second. Each copy of the server counts for itself. A queue that nobody has changed for a year is deleted.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
git clone https://github.com/harithnabilf/q-up.git
cd q-up
npm install
npm run dev
```

Open http://localhost:5173.

There is nothing else to set up. Without a database address, the server starts a temporary MongoDB that is empty again after every restart. It downloads MongoDB the first time, so the first start takes longer.

To keep your data, copy `.env.example` to `.env` and fill in the address of your own database. A free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster works.

`npm run build` and then `npm start` runs the finished version on http://localhost:3001. This needs `MONGODB_URI` in `.env`.

## Put your own copy on Vercel

1. Fork this repository and import it in Vercel. The build settings are already in `vercel.json`.
2. In the Vercel project, open Storage and add MongoDB Atlas. This sets `MONGODB_URI` for you. You can also add `MONGODB_URI` yourself with the address of a cluster you already have.
3. Deploy again, then open `/api/health` on your address. It shows `{"ok":true}` when the database works.

After that, every push to `main` updates the site by itself.

**What the free plans cover.** They are enough for a demo or for some busy days a month, not for a shop that is open every day. Vercel counts the time in which at least one page is connected. The free plan has 360 GB-hours a month and every running copy of the server uses 2 GB, so that is 180 hours for one copy. On a busy day Vercel may run two to four copies at once, which leaves about 5 to 11 days of eight hours. These numbers are calculated from Vercel's documentation, not measured. When the allowance is used up, Vercel pauses the site, and it does not come back by itself.

MongoDB Atlas pauses a free database after 30 days without a connection. To prevent that, `vercel.json` has a daily job that opens `/api/health`.

The server runs in Singapore (`sin1`). If your customers are far from there, change `regions` in `vercel.json` and pick a database close to it.

The keys for push notifications are made by the server and kept in the database. To use your own, set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.

## Project structure

```text
api/server.js        the one Vercel function, it starts the backend
client/              React app, built with Vite
  public/            icons, the bell sound and the service worker for notifications
  src/pages/         one file per page: setup, confirmation, admin, join, ticket
  src/components/    dialogs, buttons and the status circle
  src/hooks/         live queue data, notifications, screen wake lock
  src/lib/           API calls, live connection, waiting time, sound, storage, QR code page
  test/              tests for the client
server/
  src/server.js      puts the backend together
  src/routes.js      all addresses under /api
  src/queues.js      every change to a queue, as one atomic update each
  src/limit.js       limits how often one address can join or make queues
  src/live.js        Socket.IO, sends updates to browsers
  src/changes.js     listens to the MongoDB change stream
  src/push.js        push notifications
  dev.js, start.js   run the backend on your computer
  test/              tests for the server
vercel.json          build, function, daily job and address settings
```

Built with React, React Router, Vite, Express, Socket.IO, MongoDB (Node.js driver), web-push and qrcode.

## Tests

```bash
npm test
```

The server tests run against a real temporary MongoDB. They check, among other things, that 100 people joining at once get 100 different numbers, that many calls at the same moment only call one person, that every merchant action needs the admin key, that two servers on one database both send every update, and that a database that stops answering gives a clear error in time. The client tests cover the waiting time, the ordinals (21st, 112th), the version and clock check, when a page connects, rests and asks again, what a tap on a notification opens, and the QR code page.
