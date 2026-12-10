import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditSentence } from '../src/admin/auditText';
import { ADMIN_SECTIONS } from '../src/admin/roleAccess';
import { actionError, classLabel, shortTime, waited } from '../src/admin/ui/format';

test('every admin section has one menu entry with its own address', () => {
  const navigation = readFileSync('src/admin/navigation.ts', 'utf8');
  for (const section of ADMIN_SECTIONS) {
    assert.equal(navigation.match(new RegExp(`id: '${section}'`, 'g'))?.length, 1, section);
  }
  const addresses = [...navigation.matchAll(/'(\/admin[^']*)'/g)].map(match => match[1]);
  assert.equal(new Set(addresses).size, addresses.length, 'two pages share an address');
});

test('waiting times and list times read plainly', () => {
  const now = new Date('2026-12-10T12:00:00');
  const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  assert.equal(waited(before(0), now.getTime()), '1 minute');
  assert.equal(waited(before(59), now.getTime()), '59 minutes');
  assert.equal(waited(before(60), now.getTime()), '1 hour');
  assert.equal(waited(before(60 * 49), now.getTime()), '2 days');
  assert.equal(waited(null, now.getTime()), '');
  assert.match(shortTime(before(60), now), /^11:00/);
  assert.match(shortTime(before(60 * 24 * 20), now), /Nov 20/);
  assert.equal(shortTime('nope', now), '');
  assert.equal(classLabel({ program: 'BSCS', year_level: 2, section: null }), 'BSCS, 2nd year');
});

test('audit entries read as sentences and failures name the limit', () => {
  const entry = { action: 'account.role_changed', actor_name: 'Ana', target_name: 'Juan', details: { from: 'student', to: 'comm_welfare' } };
  assert.equal(auditSentence(entry), "Ana changed Juan's role from Student to Welfare Committee");
  assert.equal(auditSentence({ action: 'verification.approved', actor_name: null, target_name: null, details: {} }), "Someone approved a removed account's verification");
  assert.match(actionError({ message: 'RATE_LIMITED:retry_after=600' }, 'x'), /10 minutes/);
  assert.equal(actionError({ message: 'anything else' }, 'Try again.'), 'Try again.');
});

test('the inbox keeps its rows while it refreshes and reloads a thread only when it is opened', () => {
  const inbox = readFileSync('src/admin/sections/MessagesInbox.tsx', 'utf8');
  assert.match(inbox, /rpc\('list_concern_conversations'/);
  assert.doesNotMatch(inbox, /setList\(null\)/);
  assert.match(inbox, /<Thread key=\{selected\.id\}/);
  assert.match(inbox, /registerRealtimeChannel\(channelId\)/);
  assert.match(inbox, /removeChannel\(channel\)/);
  assert.doesNotMatch(inbox, /Tiger/);
});
