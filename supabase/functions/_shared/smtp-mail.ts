// SMTP delivery helpers for the email worker. Runtime-neutral (no Deno or Node APIs),
// so the same module is used by the Edge Function and by the unit tests.
//
// Duplicate-send policy: SMTP has no provider idempotency key. A failure that happens
// BEFORE the message body is handed to the server is definitive (safe to retry). A
// failure during or after the body transfer is AMBIGUOUS: the server may already have
// accepted the message, so it is reported as "delivery unknown" and never auto-retried.
// A deterministic Message-ID additionally lets mailbox providers collapse true duplicates.

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean; // implicit TLS (port 465). Otherwise STARTTLS is required.
  user: string;
  pass: string;
  from: string;
};

export type SmtpConfigResult =
  | { ok: true; config: SmtpConfig }
  | { ok: false; missing: string[] };

export type QueuedMail = {
  id: string;
  recipient_email: string;
  subject: string;
  html_body: string;
  provider_idempotency_key?: string | null;
};

export type OutgoingMail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  messageId: string;
};

export type SendInfo = {
  messageId?: string;
  accepted?: unknown[];
  rejected?: unknown[];
};

export type MailTransport = {
  sendMail(message: OutgoingMail): Promise<SendInfo>;
};

export type FailureClassification = { code: string; deliveryUnknown: boolean };

const DEFAULT_PORT = 465;

export function resolveSmtpConfig(readEnv: (name: string) => string | undefined): SmtpConfigResult {
  const host = readEnv('SMTP_HOST')?.trim();
  const user = readEnv('SMTP_USER')?.trim();
  const pass = readEnv('SMTP_PASS');
  const rawPort = readEnv('SMTP_PORT')?.trim();
  const from = (readEnv('SMTP_FROM') || readEnv('EMAIL_FROM'))?.trim() || (user ? `CCIS Student Council <${user}>` : '');

  const missing: string[] = [];
  if (!host) missing.push('SMTP_HOST');
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASS');

  const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) missing.push('SMTP_PORT');
  // Port 25 is blocked on the hosting platforms in use, so it is never a valid choice.
  if (port === 25) missing.push('SMTP_PORT');

  if (missing.length > 0) return { ok: false, missing: [...new Set(missing)] };
  return { ok: true, config: { host: host!, port, secure: port === 465, user: user!, pass: pass!, from } };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function domainOf(address: string): string {
  const match = /<?[^<>\s@]+@([^<>\s@]+)>?\s*$/.exec(address);
  return match ? match[1] : 'localhost';
}

export function buildMail(item: QueuedMail, config: SmtpConfig): OutgoingMail {
  const stableKey = (item.provider_idempotency_key || `queue-${item.id}`).replace(/[^A-Za-z0-9._-]/g, '-');
  return {
    from: config.from,
    to: item.recipient_email.replace(/[\r\n,;<>]/g, ''),
    // A newline in a subject would be a header-injection vector.
    subject: item.subject.replace(/[\r\n]+/g, ' ').trim(),
    html: item.html_body,
    text: htmlToText(item.html_body),
    messageId: `<${stableKey}@${domainOf(config.from)}>`,
  };
}

// Commands that run before the message body is transferred. An error raised while one
// of these is in flight means the message was definitely not accepted.
const PRE_BODY_COMMANDS = ['CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH', 'MAIL FROM', 'RCPT TO'];

export function classifySmtpFailure(error: unknown): FailureClassification {
  const err = (error ?? {}) as { code?: unknown; command?: unknown; responseCode?: unknown };
  const code = String(err.code ?? '');
  const command = String(err.command ?? '').toUpperCase();
  const responseCode = Number(err.responseCode ?? 0);

  // The server answered with an explicit refusal: not delivered.
  if (responseCode >= 400 && responseCode < 600) return { code: `SMTP_${responseCode}`, deliveryUnknown: false };
  if (code === 'EAUTH') return { code: 'SMTP_AUTH_FAILED', deliveryUnknown: false };
  if (code === 'EENVELOPE') return { code: 'SMTP_RECIPIENT_REJECTED', deliveryUnknown: false };
  if (code === 'EMESSAGE') return { code: 'SMTP_MESSAGE_REJECTED', deliveryUnknown: false };

  const beforeBody = PRE_BODY_COMMANDS.some(prefix => command === prefix || command.startsWith(`${prefix} `));
  if (beforeBody) return { code: `SMTP_${code || 'ERROR'}_BEFORE_BODY`, deliveryUnknown: false };

  // During or after the body transfer, or anything unrecognised: assume it may have been accepted.
  return { code: `SMTP_${code || 'ERROR'}_AMBIGUOUS`, deliveryUnknown: true };
}

export type SendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; code: string; deliveryUnknown: boolean };

export async function sendQueuedMail(transport: MailTransport, config: SmtpConfig, item: QueuedMail): Promise<SendResult> {
  const mail = buildMail(item, config);
  try {
    const info = await transport.sendMail(mail);
    const rejected = Array.isArray(info.rejected) ? info.rejected.length : 0;
    const accepted = Array.isArray(info.accepted) ? info.accepted.length : 0;
    if (rejected > 0 || accepted === 0) {
      return { ok: false, code: 'SMTP_RECIPIENT_REJECTED', deliveryUnknown: false };
    }
    return { ok: true, providerMessageId: info.messageId || mail.messageId };
  } catch (error) {
    return { ok: false, ...classifySmtpFailure(error) };
  }
}
