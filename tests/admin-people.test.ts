import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AUDIT_KINDS, auditSentence } from '../src/admin/auditText.ts';
import { newNames } from '../src/admin/committeeNames.ts';
import { contrast, themeProblems } from '../src/admin/themeContrast.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migration = read('supabase/migrations/20261210065744_admin_people_settings_audit.sql');

test('a pasted list becomes names, without numbers, repeats or people already listed', () => {
  const { names, repeated } = newNames('1. Juan  A. Dela Cruz\r\n• Maria Santos\tBSCS 2A\n\n- Ana Reyes\njuan a. dela cruz\nBen Cruz', ['ana reyes']);
  assert.deepEqual(names, ['Juan A. Dela Cruz', 'Maria Santos', 'Ben Cruz']);
  assert.equal(repeated, 2);
  // A surname first keeps its comma: only a tab starts another column.
  assert.deepEqual(newNames('Dela Cruz, Juan', []).names, ['Dela Cruz, Juan']);
});

test('website colors that are hard to read are called out', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.deepEqual(themeProblems({ primary: '#123524', accent: '#FFBC00', canvas: '#FAF7EA' }), []);
  assert.equal(themeProblems({ primary: '#090D16', accent: '#39FF14', canvas: '#121824' }).length, 1);
  assert.deepEqual(themeProblems({ primary: '#3FA36B', accent: '#FFF3B0', canvas: '#FFFFFF' }), ['White text on the main color is hard to read. Use a darker main color.']);
  assert.equal(themeProblems({ primary: '#F5E663', accent: '#FFBC00', canvas: '#FFFFFF' }).length, 2);
});

test('every audit action reads as a sentence and has a filter', () => {
  const actions = [
    ...['event', 'announcement', 'officer', 'committee', 'faq', 'hero'].flatMap(kind => ['created', 'updated', 'deleted'].map(verb => `${kind}.${verb}`)),
    'announcement.published', 'officer.resigned', 'officer.restored', 'committee.members_added', 'committee.members_removed',
    'settings.theme_changed', 'settings.season_changed', 'settings.feature_changed', 'account.role_changed', 'verification.approved', 'concern.replied', 'showcase.hidden',
  ];
  const kinds = AUDIT_KINDS.flatMap(kind => kind.actions);
  for (const action of actions) {
    const text = auditSentence({ action, actor_name: 'Ana', target_name: 'Juan', details: { name: 'Welfare Committee', count: 2, from: 'auto', to: 'winter' } });
    assert.match(text, /^Ana [a-z]/, action);
    assert.doesNotMatch(text, /\.|undefined|null/, action);
    assert.ok(kinds.includes(action.split('.')[0]), `${action} can be filtered`);
  }
  assert.equal(auditSentence({ action: 'committee.members_added', actor_name: 'Ana', target_name: null, details: { name: 'Welfare Committee', count: 1 } }), 'Ana added 1 member to the Welfare Committee');
  assert.equal(auditSentence({ action: 'announcement.updated', actor_name: null, target_name: null, details: { name: 'Enlistment' } }), 'Someone edited the announcement “Enlistment”');
});

test('the audit log shows twenty actions a page, on the server and in the browser', () => {
  assert.match(migration, /LIMIT 20 OFFSET \(p_page - 1\) \* 20/);
  assert.match(read('src/admin/sections/AuditLogs.tsx'), /const PAGE_SIZE = 20;/);
});

test('the public About page leaves out resigned officers and shows committee members without contact details', () => {
  const about = read('src/components/about/AboutPage.tsx');
  assert.match(about, /\.eq\('is_active', true\)/);
  assert.match(about, /committee_members\(id, full_name, role, subteam_id, display_order\)/);
  assert.match(migration, /ALTER POLICY officers_anon_read ON public\.officers USING \(is_active\)/);
  assert.doesNotMatch(/CREATE TABLE public\.committee_members \(([\s\S]*?)\n\);/.exec(migration)?.[1] ?? 'email', /email|phone|contact|student_number/);
});
