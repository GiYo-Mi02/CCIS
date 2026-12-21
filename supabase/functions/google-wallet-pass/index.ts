import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { resolveSupabasePublishableKey, resolveSupabaseSecretKey } from "../_shared/supabase-keys.js";
import {
  buildStudentObject,
  createSaveUrl,
  createWalletClient,
  resolveWalletConfig,
  WalletError,
  type WalletClient,
  type WalletProfile,
} from "../_shared/google-wallet.ts";

/**
 * Issues or refreshes the caller's own CCIS Student ID pass in Google Wallet.
 *
 * POST { "action": "save" }  → writes the pass and returns { saveUrl } for the browser to open.
 * POST { "action": "sync" }  → rewrites a pass the student already saved (after a QR change);
 *                              does nothing when they never saved one.
 *
 * Callers only ever act on their own profile: there is no profile id in the request.
 */

const MAX_BODY_BYTES = 2_048;
const ACTIONS = new Set(["save", "sync"]);
type Action = "save" | "sync";

const json = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

async function readAction(req: Request): Promise<Action> {
  const contentType = req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("UNSUPPORTED_MEDIA_TYPE");
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) throw new Error("PAYLOAD_TOO_LARGE");
  let body: { action?: unknown };
  try {
    body = JSON.parse(raw) as { action?: unknown };
  } catch {
    throw new Error("INVALID_ACTION");
  }
  if (typeof body.action !== "string" || !ACTIONS.has(body.action)) throw new Error("INVALID_ACTION");
  return body.action as Action;
}

// One client per isolate keeps the Google access token and the "class exists" check warm.
let walletClient: WalletClient | null = null;

serve(async (req: Request) => {
  const requestId = crypto.randomUUID();
  const corsOrigin = Deno.env.get("APP_ORIGIN") || "*";
  const corsHeaders = {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { success: false, error: "METHOD_NOT_ALLOWED" }, { ...corsHeaders, Allow: "POST" });

  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json(401, { success: false, error: "UNAUTHORIZED" }, corsHeaders);
  }

  let action: Action;
  try {
    action = await readAction(req);
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_REQUEST";
    const status = code === "PAYLOAD_TOO_LARGE" ? 413 : code === "UNSUPPORTED_MEDIA_TYPE" ? 415 : 400;
    return json(status, { success: false, error: code }, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = resolveSupabasePublishableKey((name) => Deno.env.get(name));
  const serviceRoleKey = resolveSupabaseSecretKey((name) => Deno.env.get(name));
  const wallet = resolveWalletConfig((name) => Deno.env.get(name));
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !wallet.ok) {
    // Secret names only, never values.
    const missing = wallet.ok ? "" : ` missing=${wallet.missing.join(",")}`;
    console.error(`[google-wallet:${requestId}] configuration_error${missing}`);
    return json(503, { success: false, error: "SERVICE_NOT_CONFIGURED" }, corsHeaders);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser();
  if (authError || !authData.user) return json(401, { success: false, error: "UNAUTHORIZED" }, corsHeaders);
  const userId = authData.user.id;

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: retryAfter, error: rateError } = await admin.rpc("consume_edge_rate_limit", {
    p_operation: "google_wallet",
    p_subject: userId,
    p_limit: 10,
    p_window_seconds: 3600,
  });
  if (rateError) return json(500, { success: false, error: "RATE_LIMIT_CHECK_FAILED" }, corsHeaders);
  if (Number(retryAfter) > 0) {
    return json(429, { success: false, error: "RATE_LIMITED" }, {
      ...corsHeaders,
      "Retry-After": String(retryAfter),
    });
  }

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id, full_name, student_number, program, year_level, section, attendance_qr_code, status, banned, banned_until")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) return json(500, { success: false, error: "PROFILE_LOOKUP_FAILED" }, corsHeaders);
  const banned = profile?.banned && (!profile.banned_until || Date.parse(profile.banned_until) > Date.now());
  if (!profile || profile.status !== "approved" || banned) {
    return json(403, { success: false, error: "FORBIDDEN" }, corsHeaders);
  }
  if (typeof profile.attendance_qr_code !== "string" || !profile.attendance_qr_code) {
    return json(409, { success: false, error: "PASS_NOT_ISSUED" }, corsHeaders);
  }

  const { config } = wallet;
  try {
    walletClient ??= createWalletClient(config);
    const object = buildStudentObject(config.issuerId, profile as WalletProfile, config.origin);
    await walletClient.ensureClass();
    const outcome = await walletClient.upsertObject(object, action === "save");
    console.log(`[google-wallet:${requestId}] action=${action} outcome=${outcome}`);

    if (action === "sync") return json(200, { success: true, synced: outcome !== "missing" }, corsHeaders);
    return json(200, { success: true, saveUrl: await createSaveUrl(config, object.id) }, corsHeaders);
  } catch (error) {
    if (error instanceof WalletError) {
      // A rejected service account or key can come back as an auth error at any time.
      if (error.code === "GOOGLE_AUTH_FAILED") walletClient = null;
      console.error(`[google-wallet:${requestId}] ${error.code.toLowerCase()} status=${error.status ?? "none"}`);
    } else {
      console.error(`[google-wallet:${requestId}] unexpected_error`);
    }
    return json(502, { success: false, error: "WALLET_UNAVAILABLE" }, corsHeaders);
  }
});
