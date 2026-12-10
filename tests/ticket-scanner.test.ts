import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const scannerSource = readFileSync(
  new URL('../src/admin/sections/TicketScanner.tsx', import.meta.url),
  'utf8',
);

test('ticket scanner keeps camera discovery stable and supports laptop webcams', () => {
  assert.match(scannerSource, /const refreshCameras = useCallback\(async \(\) => \{/);
  assert.match(scannerSource, /\}, \[\]\);/);
  assert.match(scannerSource, /facingMode: "environment"/);
  assert.match(scannerSource, /facingMode: "user"/);
  assert.match(scannerSource, /addEventListener\?\.\('devicechange'/);
  assert.doesNotMatch(scannerSource, /\}, \[selectedCameraId\]\);/);
});

test('ticket scanner checks every pass against the chosen event, on the server', () => {
  assert.match(scannerSource, /\.rpc\('check_in_pass', \{ p_event_id: forEvent, \.\.\.pass \}\)/);
  assert.doesNotMatch(scannerSource, /\.from\('event_registrations'\)/);
});

test('issued and printed tickets route to registration while only the current pass format routes to audience', async () => {
  const { parseAttendancePass, registrationPass } = await import('../src/lib/attendancePass');
  const id = '12345678-1234-4321-8765-012345678901';
  for (const value of [id, registrationPass(id)]) {
    assert.deepEqual(parseAttendancePass(value), { kind: 'registration', id });
  }
  const token = 'CCIS-PASS-' + id;
  assert.deepEqual(parseAttendancePass(token), { kind: 'audience', token });
  for (const value of ['K00000001', 'CCIS-AUDIENCE:' + id, JSON.stringify({ profile_id: id })]) {
    assert.equal(parseAttendancePass(value), null);
  }
});
