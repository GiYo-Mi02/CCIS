import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import test from 'node:test';
import sharp from 'sharp';
import fileHandler from '../api/event-forms/file';
import sweepHandler from '../api/event-forms/sweep';
import { downloadName, EVENT_FORM_OBJECT_KEY, MAX_FORM_FILE_BYTES, prepareFormFile } from '../api/_lib/event-form-files';
import { MediaRequestError } from '../api/_lib/media-policy';
import { createR2Store, readR2Object } from '../api/_lib/r2';
import { likertRows, numberResult, optionBars, ratingResult } from '../src/admin/evaluationStats';
import { csvCell, registrantsCsv, registrantTag, type Registrant } from '../src/admin/registrants';
import { scanFailure, scanResult } from '../src/admin/scanResult';
import {
  answerProblems, answersToSend, answerText, changeType, cleanQuestions, copyQuestion, formProblems, keepAnswered, newQuestion,
  standardEvaluation, withAnswer, type FormQuestion,
} from '../src/lib/eventForms';
import { eventDateLabel, eventTimeLabel, manilaToday } from '../src/lib/eventTime';

const question = (change: Partial<FormQuestion> & Pick<FormQuestion, 'type'>): FormQuestion => ({ id: `q-${change.type}`, label: 'A question', ...change });
const ID_PATTERN = /^[a-z0-9-]{4,40}$/;

test('new questions are ones the database accepts once they are worded', () => {
  for (const item of standardEvaluation()) assert.match(item.id, ID_PATTERN);
  assert.deepEqual(formProblems(standardEvaluation()), {});
  assert.ok(!standardEvaluation().some(item => item.type === 'file'), 'evaluations never ask for files');

  const original = newQuestion('choice', 'Track');
  const copy = copyQuestion(original);
  assert.notEqual(copy.id, original.id);
  copy.options?.push('Extra');
  assert.equal(original.options?.length, 2, 'a copy shares nothing with its original');
});

test('a form names what keeps it from being saved', () => {
  const problems = formProblems([
    question({ id: 'a', type: 'short', label: '  ' }),
    question({ id: 'b', type: 'choice', options: [] }),
    question({ id: 'c', type: 'choice', options: ['One', 'One'] }),
    question({ id: 'd', type: 'likert', rows: ['Row'], columns: ['Only one'] }),
    question({ id: 'e', type: 'number', min: 5, max: 2 }),
    question({ id: 'f', type: 'choice', options: ['x'.repeat(201)] }),
    question({ id: 'ok', type: 'dropdown', options: ['One', 'Two'] }),
  ]);
  assert.deepEqual(Object.keys(problems), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('saving tidies questions and drops what another type left behind', () => {
  const [clean] = cleanQuestions([{ ...question({ type: 'short', label: ' Team name ' }), options: ['Left over'], help: '  ', min: 3 }]);
  assert.deepEqual(clean, { id: 'q-short', type: 'short', label: 'Team name' });
  const [choice] = cleanQuestions([question({ type: 'choice', options: [' Web ', '', 'Mobile'] })]);
  assert.deepEqual(choice.options, ['Web', 'Mobile']);
  assert.equal(changeType(question({ type: 'choice', options: ['Web'] }), 'dropdown').options?.[0], 'Web');
});

test('questions that were answered are hidden, not deleted or changed in type', () => {
  const saved = [question({ id: 'keep', type: 'short' }), question({ id: 'removed', type: 'number' }), question({ id: 'changed', type: 'short' }), question({ id: 'title', type: 'heading' })];
  const edited = [question({ id: 'keep', type: 'short', label: 'Reworded' }), question({ id: 'changed', type: 'paragraph' })];
  const result = keepAnswered(saved, edited);
  for (const before of saved.filter(item => item.type !== 'heading')) {
    const after = result.find(item => item.id === before.id);
    assert.equal(after?.type, before.type, `${before.id} keeps its type`);
  }
  assert.deepEqual(result.filter(item => item.archived).map(item => item.id).sort(), ['changed', 'removed']);
  assert.ok(result.some(item => item.type === 'paragraph' && item.id !== 'changed' && !item.archived));
  assert.equal(new Set(result.map(item => item.id)).size, result.length);
});

test('a student is told what is missing, and only real answers are sent', () => {
  const questions = [
    question({ id: 'name', type: 'short', required: true }),
    question({ id: 'age', type: 'number', min: 1, max: 5 }),
    question({ id: 'grid', type: 'likert', rows: ['A', 'B'], columns: ['No', 'Yes'], required: true }),
    question({ id: 'form', type: 'file', required: true }),
    question({ id: 'old', type: 'short', required: true, archived: true }),
    question({ id: 'head', type: 'heading' }),
  ];
  assert.deepEqual(Object.keys(answerProblems(questions, { name: '   ', age: 9, grid: { A: 'Yes' } })), ['name', 'age', 'grid', 'form']);
  const answers = { name: ' Null ', age: 3, grid: { A: 'Yes', B: 'No' }, form: 'id', old: 'hidden', stray: 'x' };
  assert.deepEqual(answerProblems(questions, answers), {});
  assert.deepEqual(answersToSend(questions, answers), { name: 'Null', age: 3, grid: { A: 'Yes', B: 'No' }, form: 'id' });
  assert.deepEqual(withAnswer({ a: 'x' }, 'a', undefined), {});
  assert.equal(answerText(question({ type: 'likert', rows: ['A', 'B'] }), { B: 'No', A: 'Yes' }), 'A: Yes; B: No');
});

const registrant = (change: Partial<Registrant> = {}): Registrant => ({
  id: 'r1', status: 'confirmed', registered_at: '2026-12-10T04:00:00Z', attended_at: null, attendance_origin: 'registered',
  full_name: 'Ana Cruz', student_number: 'K12345678', email: 'ana@umak.edu.ph', program: 'BSCS', year_level: 2, section: 'ACSAD', avatar_url: null, answers: null, ...change,
});

test('the downloaded list cannot run as a formula and keeps commas and line breaks in their cell', () => {
  for (const value of ['=HYPERLINK("http://evil")', '+1', '-1', '@SUM(A1)', '\t=1', ' =1']) {
    assert.ok(csvCell(value).replace(/^"/, '').startsWith("'"), value);
  }
  assert.equal(csvCell('Cruz, "Ana"'), '"Cruz, ""Ana"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell(null), '');

  const questions = [question({ id: 'team', type: 'short', label: 'Team' }), question({ id: 'doc', type: 'file', label: 'Consent' })];
  const csv = registrantsCsv([registrant({ answers: { team: '=1+1', doc: 'file-1' } })], questions, new Map([['file-1', 'consent.pdf']]));
  const [header, row] = csv.split('\r\n');
  assert.ok(header.endsWith('Attended,Team,Consent'));
  assert.ok(row.endsWith(",'=1+1,consent.pdf"));
  assert.equal(registrantTag(registrant({ status: 'attended', attendance_origin: 'walk_in' })).label, 'Walk-in');
});

test('the door shows one plain answer for every outcome', () => {
  const student = { full_name: 'Ana', student_number: 'K1', program: null, year_level: null, section: null, avatar_url: null };
  assert.equal(scanResult({ outcome: 'in', student, registered: true }, true).title, 'Let in');
  assert.match(scanResult({ outcome: 'in', student, registered: false }, true).text, /Walk-in/);
  assert.equal(scanResult({ outcome: 'already', student, attended_at: '2026-12-10T04:00:00Z' }, true).kind, 'already');
  assert.match(scanResult({ outcome: 'wrong_event', student, ticket_event: 'AI-TECH' }, true).text, /AI-TECH/);
  for (const outcome of ['wrong_event', 'cancelled', 'not_verified', 'banned', 'not_found'] as const) {
    assert.equal(scanResult({ outcome }, true).kind, 'no', outcome);
  }
  assert.equal(scanFailure('anything').kind, 'failed', 'a scan that failed is never shown as an answer');
});

test('evaluation numbers add up', () => {
  const { average, bars } = ratingResult([5, 5, 4, 2]);
  assert.equal(average, 4);
  assert.deepEqual(bars.map(bar => bar.count), [2, 1, 0, 1, 0]);
  assert.deepEqual(numberResult([1, 2, 6]), { average: 3, lowest: 1, highest: 6 });
  assert.deepEqual(optionBars(question({ type: 'checkboxes', options: ['A', 'B'] }), [['A', 'B'], ['A'], ['Old name']]).map(bar => [bar.label, bar.count]), [['A', 2], ['B', 1], ['Old name', 1]]);
  const [first, second] = likertRows(question({ type: 'likert', rows: ['X', 'Y'], columns: ['No', 'Yes'] }), [{ X: 'Yes', Y: 'No' }, { X: 'No' }]);
  assert.equal(first.average, 1.5);
  assert.equal(second.total, 1);
});

test('event dates and times read plainly, in Manila time', () => {
  assert.equal(manilaToday(new Date('2026-12-10T17:00:00Z')), '2026-12-11');
  assert.equal(eventTimeLabel('00:30:00'), '12:30 AM');
  assert.equal(eventTimeLabel('13:05:00'), '1:05 PM');
  assert.equal(eventTimeLabel(null), '');
  assert.match(eventDateLabel('2026-12-10'), /Dec 10, 2026/);
});

const refused = (code: string) => (error: unknown) => error instanceof MediaRequestError && error.code === code;

test('a file is what its content says it is', async () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\nendobj\n%%EOF\n');
  assert.equal((await prepareFormFile(pdf)).contentType, 'application/pdf');
  await assert.rejects(prepareFormFile(Buffer.from('%PDF-1.4 cut short')), refused('INVALID_FILE'));
  await assert.rejects(prepareFormFile(Buffer.alloc(0)), refused('EMPTY_FILE'));
  await assert.rejects(prepareFormFile(Buffer.alloc(MAX_FORM_FILE_BYTES + 1)), refused('FILE_TOO_LARGE'));
  for (const text of ['<html><script>alert(1)</script></html>', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', 'MZ executable']) {
    await assert.rejects(prepareFormFile(Buffer.from(text)), refused('INVALID_FILE'), text);
  }

  const photo = await sharp({ create: { width: 2600, height: 40, channels: 3, background: '#123524' } }).withMetadata({ exif: { IFD0: { Copyright: 'secret' } } }).jpeg().toBuffer();
  const prepared = await prepareFormFile(photo);
  const metadata = await sharp(prepared.body).metadata();
  assert.equal(prepared.contentType, 'image/webp');
  assert.equal(metadata.width, 2000);
  assert.equal(metadata.exif, undefined, 'hidden data is dropped');
});

test('form files live under their own private keys and download under a safe name', async () => {
  const id = '12345678-1234-4321-8765-012345678901';
  for (const key of [`event-forms/${id}.pdf`, `event-forms/${id}.webp`]) assert.match(key, EVENT_FORM_OBJECT_KEY);
  for (const key of [`event-forms/${id}.html`, `event-forms/../${id}.pdf`, `posts/${id}/main.webp`, `event-forms/${id}.pdf/x`]) assert.doesNotMatch(key, EVENT_FORM_OBJECT_KEY);

  const env = { R2_ACCOUNT_ID: 'a'.repeat(32), R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret', R2_PRIVATE_BUCKET: 'test-bucket', R2_BUCKET: 'test-bucket' };
  await assert.rejects(async () => createR2Store(env, EVENT_FORM_OBJECT_KEY).delete(`posts/${id}/main.webp`));
  await assert.rejects(async () => readR2Object(`event-forms/${id}.pdf`, env), 'showcase reads never reach form files');

  assert.equal(downloadName('consent form.exe', 'application/pdf'), 'consent form.pdf');
  assert.doesNotMatch(downloadName('../"evil\r\nX: y.pdf', 'application/pdf'), /["\r\n/\\]/);
});

function fakeResponse() {
  const response = { statusCode: 200, payload: '', headers: {} as Record<string, string>, setHeader(name: string, value: string) { response.headers[name.toLowerCase()] = value; }, end(payload: string) { response.payload = payload; } };
  return response;
}

test('form files and their clean-up refuse callers who prove nothing', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'a-long-enough-test-cron-secret';
  try {
    for (const method of ['GET', 'POST', 'DELETE']) {
      const response = fakeResponse();
      await fileHandler({ method, headers: {}, url: '/api/event-forms/file' } as never, response as unknown as ServerResponse);
      assert.equal(response.statusCode, 401, method);
    }
    for (const request of [{ method: 'GET', headers: {} }, { method: 'GET', headers: { authorization: 'Bearer wrong' } }, { method: 'POST', headers: { authorization: 'Bearer a-long-enough-test-cron-secret' } }]) {
      const response = fakeResponse();
      await sweepHandler(request as never, response as unknown as ServerResponse);
      assert.equal(response.statusCode, 401);
    }
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous;
  }
});

test('only the event pages open one item by its address', () => {
  const navigation = readFileSync('src/admin/navigation.ts', 'utf8');
  assert.match(navigation, /ITEM_PAGES: readonly AdminSection\[\] = \['events', 'registration'\]/);
  assert.match(navigation, /return \/\^\[0-9a-f-\]\{36\}\$\/\.test\(item\) \? item : null/);
});
