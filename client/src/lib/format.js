export const formatTicket = (number) => `#${String(number).padStart(3, '0')}`;

// 1st, 2nd, 3rd, 4th, 11th, 21st, 112th
export function ordinal(number) {
  const lastTwo = number % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${number}th`;
  return `${number}${{ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] ?? 'th'}`;
}

// 04:35, or 1 h 05 min for long waits
export function formatWait(seconds) {
  const pad = (value) => String(value).padStart(2, '0');
  if (seconds < 3600) return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
  const minutes = Math.ceil(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${pad(minutes % 60)} min`;
}

export function formatClock(date) {
  return new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
