const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ticketPrefix = 'CCIS-TICKET-';
const audiencePrefix = 'CCIS-PASS-';

export function registrationPass(id: string): string {
  return ticketPrefix + id;
}

export function parseAttendancePass(value: string) {
  const text = value.trim();
  if (text.startsWith(audiencePrefix) && uuid.test(text.slice(audiencePrefix.length))) {
    return { kind: 'audience', token: text } as const;
  }
  const id = text.startsWith(ticketPrefix) ? text.slice(ticketPrefix.length) : text;
  return uuid.test(id) ? { kind: 'registration', id } as const : null;
}
