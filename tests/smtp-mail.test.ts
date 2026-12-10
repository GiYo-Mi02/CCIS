import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMail,
  classifySmtpFailure,
  htmlToText,
  resolveSmtpConfig,
  sendQueuedMail,
  type MailTransport,
  type OutgoingMail,
  type SendResult,
  type SmtpConfig,
  type SmtpConfigResult,
} from '../supabase/functions/_shared/smtp-mail.ts';

const reader = (values: Record<string, string | undefined>) => (name: string) => values[name];
const failure = (result: SmtpConfigResult): string[] => {
  assert.equal(result.ok, false);
  return result.ok ? [] : result.missing;
};
const sendFailure = (result: SendResult): { code: string; deliveryUnknown: boolean } => {
  assert.equal(result.ok, false);
  if (result.ok) throw new Error('expected a failed send');
  return result;
};
const config: SmtpConfig = { host: 'smtp.example.test', port: 465, secure: true, user: 'sender@example.test', pass: 'x', from: 'CCIS <sender@example.test>' };
const item = { id: 'abc-123', recipient_email: 'student@umak.edu.ph', subject: 'Hello', html_body: '<p>Hi <b>there</b></p>', provider_idempotency_key: 'event-ticket-1' };

test('resolves SMTP settings and picks implicit TLS only for port 465', () => {
  const implicit = resolveSmtpConfig(reader({ SMTP_HOST: 'h', SMTP_USER: 'u@x.test', SMTP_PASS: 'p' }));
  assert.ok(implicit.ok);
  if (implicit.ok) {
    assert.equal(implicit.config.port, 465);
    assert.equal(implicit.config.secure, true);
    assert.equal(implicit.config.from, 'CCIS Student Council <u@x.test>');
  }
  const starttls = resolveSmtpConfig(reader({ SMTP_HOST: 'h', SMTP_USER: 'u@x.test', SMTP_PASS: 'p', SMTP_PORT: '587', SMTP_FROM: 'Council <c@x.test>' }));
  assert.ok(starttls.ok);
  if (starttls.ok) {
    assert.equal(starttls.config.secure, false);
    assert.equal(starttls.config.from, 'Council <c@x.test>');
  }
});

test('reports which settings are missing and rejects blocked or invalid ports', () => {
  const missing = failure(resolveSmtpConfig(reader({})));
  assert.ok(missing.includes('SMTP_HOST') && missing.includes('SMTP_USER') && missing.includes('SMTP_PASS'));
  for (const port of ['25', '0', '70000', 'abc']) {
    const rejected = failure(resolveSmtpConfig(reader({ SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_PORT: port })));
    assert.ok(rejected.includes('SMTP_PORT'), `port ${port} must be rejected`);
  }
});

test('builds a safe message with a deterministic Message-ID and a plain-text part', () => {
  const mail = buildMail({ ...item, subject: 'Line one\r\nBcc: attacker@evil.test' }, config);
  assert.equal(mail.subject, 'Line one Bcc: attacker@evil.test');
  assert.ok(!/[\r\n]/.test(mail.subject));
  assert.equal(mail.to, 'student@umak.edu.ph');
  assert.equal(mail.messageId, '<event-ticket-1@example.test>');
  assert.equal(buildMail(item, config).messageId, mail.messageId, 'Message-ID must be stable across retries');
  assert.equal(mail.text, 'Hi there');
  assert.equal(buildMail({ ...item, provider_idempotency_key: '' }, config).messageId, '<queue-abc-123@example.test>');
  assert.ok(!/[,;<>\r\n]/.test(buildMail({ ...item, recipient_email: 'a@b.test>,evil@x.test\r\n' }, config).to), 'recipient must not carry extra addresses');
});

test('strips markup without leaking scripts or styles', () => {
  assert.equal(htmlToText('<style>p{color:red}</style><p>One</p><script>alert(1)</script><p>Two&nbsp;&amp;&nbsp;three</p>'), 'One\nTwo & three');
});

test('failures before the body transfer are definitive and safe to retry', () => {
  for (const [command, code] of [['CONN', 'ECONNECTION'], ['CONN', 'ETIMEDOUT'], ['EHLO', 'ETIMEDOUT'], ['STARTTLS', 'ESOCKET'], ['MAIL FROM', 'EENVELOPE'], ['RCPT TO', 'ESOCKET']]) {
    const result = classifySmtpFailure({ code, command });
    assert.equal(result.deliveryUnknown, false, `${command}/${code}`);
  }
  assert.deepEqual(classifySmtpFailure({ code: 'EAUTH', command: 'AUTH PLAIN', responseCode: 535 }), { code: 'SMTP_535', deliveryUnknown: false });
  assert.deepEqual(classifySmtpFailure({ code: 'EENVELOPE' }), { code: 'SMTP_RECIPIENT_REJECTED', deliveryUnknown: false });
});

test('failures during or after the body transfer are ambiguous and never auto-retried', () => {
  for (const [command, code] of [['DATA', 'ETIMEDOUT'], ['DATA END', 'ETIMEDOUT'], ['DATA', 'ESOCKET'], ['', 'ECONNRESET'], [undefined, undefined]]) {
    const result = classifySmtpFailure({ code, command });
    assert.equal(result.deliveryUnknown, true, `${command}/${code}`);
  }
  assert.equal(classifySmtpFailure(undefined).deliveryUnknown, true);
  assert.equal(classifySmtpFailure(new Error('boom')).deliveryUnknown, true);
  // An explicit server refusal after the body is still a definitive "not delivered".
  assert.deepEqual(classifySmtpFailure({ command: 'DATA END', responseCode: 550 }), { code: 'SMTP_550', deliveryUnknown: false });
});

test('sendQueuedMail reports success with the provider message id', async () => {
  const sent: OutgoingMail[] = [];
  const transport: MailTransport = { sendMail: async message => { sent.push(message); return { messageId: '<server-id@example.test>', accepted: [message.to], rejected: [] }; } };
  const result = await sendQueuedMail(transport, config, item);
  assert.deepEqual(result, { ok: true, providerMessageId: '<server-id@example.test>' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from, config.from);
});

test('sendQueuedMail treats a rejected recipient as a definitive failure', async () => {
  const transport: MailTransport = { sendMail: async message => ({ accepted: [], rejected: [message.to] }) };
  assert.deepEqual(await sendQueuedMail(transport, config, item), { ok: false, code: 'SMTP_RECIPIENT_REJECTED', deliveryUnknown: false });
});

test('sendQueuedMail never throws and classifies transport errors', async () => {
  const ambiguous: MailTransport = { sendMail: async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT', command: 'DATA END' }); } };
  assert.equal(sendFailure(await sendQueuedMail(ambiguous, config, item)).deliveryUnknown, true);
  const definitive: MailTransport = { sendMail: async () => { throw Object.assign(new Error('refused'), { code: 'ECONNECTION', command: 'CONN' }); } };
  assert.equal(sendFailure(await sendQueuedMail(definitive, config, item)).deliveryUnknown, false);
});

test('the edge function no longer depends on a third-party mail API', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync('supabase/functions/process-email-queue/index.ts', 'utf8');
  assert.ok(!/resend/i.test(source));
  assert.ok(source.includes('sendQueuedMail') && source.includes('npm:nodemailer@10.6.5'));
  assert.ok(!/console\.(log|warn|error)\([^)]*recipient/i.test(source), 'recipient addresses must not be logged');
  const ticket = readFileSync('supabase/functions/send-ticket-email/index.ts', 'utf8');
  for (const line of ticket.split('\n').filter(line => line.includes('console.'))) {
    assert.doesNotMatch(line, /registrationId|registration\.id|logicalKey|access_token|profile\.email/);
  }
});
