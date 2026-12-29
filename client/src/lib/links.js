export const joinLink = (queueId) => `${window.location.origin}/queue/${queueId}`;

// The key is behind the #, so browsers never send it along when they load the page.
export const adminLink = (queueId, key) => `${window.location.origin}/admin/${queueId}#${key}`;
