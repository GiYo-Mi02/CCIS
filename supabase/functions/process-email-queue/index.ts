import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { resolveSupabaseSecretKey } from "../_shared/supabase-keys.js";
import nodemailer from "npm:nodemailer@10.6.5";
import { resolveSmtpConfig, sendQueuedMail, type MailTransport } from "../_shared/smtp-mail.ts";

const JSON_HEADERS = { "Content-Type": "application/json" };
const MAX_BODY_BYTES = 1_024;
const BATCH_SIZE = 10;
const PROVIDER_TIMEOUT_MS = 10_000;

type QueueItem = {
  id: string;
  recipient_email: string;
  subject: string;
  html_body: string;
  provider_idempotency_key: string;
};

const json = (status: number, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });

async function timingSafeEquals(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  const size = Math.max(leftBytes.length, rightBytes.length, 1);
  const leftPadded = new Uint8Array(size);
  const rightPadded = new Uint8Array(size);
  leftPadded.set(leftBytes);
  rightPadded.set(rightBytes);
  const key = await crypto.subtle.importKey(
    "raw",
    leftPadded,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const leftMac = new Uint8Array(await crypto.subtle.sign("HMAC", key, leftPadded));
  const rightMac = new Uint8Array(await crypto.subtle.sign("HMAC", key, rightPadded));
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < leftMac.length; index += 1) {
    difference |= leftMac[index] ^ rightMac[index];
  }
  return difference === 0;
}

async function readBoundedJson(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("UNSUPPORTED_MEDIA_TYPE");
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
  if (!raw.trim()) return {};
  const value = JSON.parse(raw);
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("INVALID_JSON");
  return value as Record<string, unknown>;
}

serve(async (req: Request) => {
  const requestId = crypto.randomUUID();

  if (req.method === "OPTIONS") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json(405, { success: false, error: "METHOD_NOT_ALLOWED" }, { Allow: "POST" });

  try {
    await readBoundedJson(req);
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_REQUEST";
    const status = code === "PAYLOAD_TOO_LARGE" ? 413 : code === "UNSUPPORTED_MEDIA_TYPE" ? 415 : 400;
    return json(status, { success: false, error: code });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = resolveSupabaseSecretKey((name) => Deno.env.get(name));
  const workerSecret = Deno.env.get("EMAIL_WORKER_SECRET");
  const smtp = resolveSmtpConfig((name) => Deno.env.get(name));

  if (!supabaseUrl || !serviceRoleKey || !workerSecret || !smtp.ok) {
    console.error(`[email-worker:${requestId}] configuration_error`);
    return json(503, { success: false, error: "WORKER_NOT_CONFIGURED" });
  }

  const presentedSecret = req.headers.get("x-queue-worker-secret") || "";
  if (!presentedSecret || !(await timingSafeEquals(presentedSecret, workerSecret))) {
    console.warn(`[email-worker:${requestId}] authentication_rejected`);
    return json(401, { success: false, error: "UNAUTHORIZED" });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: retryAfter, error: rateError } = await admin.rpc("consume_edge_rate_limit", {
    p_operation: "process_email_queue",
    p_subject: "global",
    p_limit: 12,
    p_window_seconds: 60,
  });
  if (rateError) {
    console.error(`[email-worker:${requestId}] rate_limit_check_failed code=${rateError.code || "UNKNOWN"}`);
    return json(500, { success: false, error: "RATE_LIMIT_CHECK_FAILED" });
  }
  if (Number(retryAfter) > 0) {
    return json(429, { success: false, error: "RATE_LIMITED" }, { "Retry-After": String(retryAfter) });
  }

  const { error: outboxError } = await admin.rpc("expand_email_outbox", { p_limit: 25 });
  if (outboxError) {
    console.error(`[email-worker:${requestId}] outbox_expansion_failed code=${outboxError.code || "UNKNOWN"}`);
    return json(500, { success: false, error: "OUTBOX_EXPANSION_FAILED" });
  }

  const workerId = `edge-${requestId}`;
  const { data, error: dequeueError } = await admin.rpc("dequeue_emails", {
    p_limit: BATCH_SIZE,
    p_worker_id: workerId,
  });
  if (dequeueError) {
    console.error(`[email-worker:${requestId}] dequeue_failed code=${dequeueError.code || "UNKNOWN"}`);
    return json(500, { success: false, error: "DEQUEUE_FAILED" });
  }

  const smtpConfig = smtp.config;
  const transport = nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port,
    secure: smtpConfig.secure,
    requireTLS: !smtpConfig.secure,
    auth: { user: smtpConfig.user, pass: smtpConfig.pass },
    pool: true,
    maxConnections: 3,
    maxMessages: 20,
    connectionTimeout: PROVIDER_TIMEOUT_MS,
    greetingTimeout: PROVIDER_TIMEOUT_MS,
    socketTimeout: PROVIDER_TIMEOUT_MS * 2,
  }) as unknown as MailTransport & { close(): void };

  const results: Array<{ id: string; status: string }> = [];
  try {
    await Promise.all(((data || []) as QueueItem[]).map(async item => {
      const outcome = await sendQueuedMail(transport, smtpConfig, item);

      if (!outcome.ok) {
        await admin.rpc("fail_email_delivery", {
          p_email_id: item.id,
          p_worker_id: workerId,
          p_error_code: outcome.code,
          p_delivery_unknown: outcome.deliveryUnknown,
        });
        console.warn(
          `[email-worker:${requestId}] item=${item.id} ${outcome.deliveryUnknown ? "outcome_unknown" : "failed"} code=${outcome.code}`,
        );
        results.push({ id: item.id, status: outcome.deliveryUnknown ? "delivery_unknown" : "failed" });
        return;
      }

      const { data: completed, error: completeError } = await admin.rpc("complete_email_delivery", {
        p_email_id: item.id,
        p_worker_id: workerId,
        p_provider_message_id: outcome.providerMessageId,
      });
      if (completeError || completed !== true) {
        console.error(`[email-worker:${requestId}] item=${item.id} completion_write_failed`);
        results.push({ id: item.id, status: "completion_unknown" });
        return;
      }

      console.log(`[email-worker:${requestId}] item=${item.id} sent`);
      results.push({ id: item.id, status: "sent" });
    }));
  } finally {
    transport.close();
  }

  return json(200, { success: true, processed: results.length, results });
});
