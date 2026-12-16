import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET")!;

const ALLOWED_ORIGINS = ["https://spotigraj.app", "https://www.spotigraj.app"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "OPTIONS, POST",
    "Vary": "Origin",
  };
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

const json = (body: unknown, status: number, corsHeaders: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function base64UrlEncode(bytes: ArrayBuffer): string {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signUserId(userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`profile-reminder:${userId}`));
  return base64UrlEncode(signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = corsFor(req);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ status: "invalid_link" }, 405, corsHeaders);

  let body: { u?: string; s?: string; a?: string };
  try {
    body = await req.json();
  } catch {
    return json({ status: "invalid_link" }, 403, corsHeaders);
  }

  const u = typeof body.u === "string" ? body.u : "";
  const s = typeof body.s === "string" ? body.s : "";
  const a = body.a;

  if (!UUID_RE.test(u) || (a !== "snooze" && a !== "stop") || !s) {
    return json({ status: "invalid_link" }, 403, corsHeaders);
  }

  const expectedSignature = await signUserId(u);
  if (!timingSafeEqual(s, expectedSignature)) {
    return json({ status: "invalid_link" }, 403, corsHeaders);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const { data: reminder, error: reminderError } = await admin
    .from("profile_reminders")
    .select("opted_out, next_at, snooze_count")
    .eq("user_id", u)
    .maybeSingle();

  if (reminderError) {
    console.error("profile-reminder-action: błąd odczytu profile_reminders:", reminderError);
    return json({ status: "error" }, 500, corsHeaders);
  }
  if (!reminder) return json({ status: "not_found" }, 404, corsHeaders);

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("id", u)
    .maybeSingle();

  if (profileError) {
    console.error("profile-reminder-action: błąd odczytu profiles:", profileError);
    return json({ status: "error" }, 500, corsHeaders);
  }
  if (profile) return json({ status: "has_profile" }, 200, corsHeaders);

  if (a === "stop") {
    const { error: updateError } = await admin
      .from("profile_reminders")
      .update({ opted_out: true, next_at: null, updated_at: new Date().toISOString() })
      .eq("user_id", u);

    if (updateError) {
      console.error("profile-reminder-action: błąd zapisu stop:", updateError);
      return json({ status: "error" }, 500, corsHeaders);
    }
    return json({ status: "stopped" }, 200, corsHeaders);
  }

  // a === "snooze"
  if (reminder.opted_out) {
    return json({ status: "stopped" }, 200, corsHeaders);
  }

  const now = new Date();
  if (reminder.next_at && new Date(reminder.next_at) > now) {
    return json(
      { status: "snoozed", next_at: reminder.next_at, snoozes_left: 3 - reminder.snooze_count },
      200,
      corsHeaders,
    );
  }

  if (reminder.snooze_count >= 3) {
    return json({ status: "limit" }, 409, corsHeaders);
  }

  const nextAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3, 17, 55, 0));

  const { data: updated, error: snoozeError } = await admin
    .from("profile_reminders")
    .update({
      next_at: nextAt.toISOString(),
      snooze_count: reminder.snooze_count + 1,
      updated_at: now.toISOString(),
    })
    .eq("user_id", u)
    .eq("opted_out", false)
    .lt("snooze_count", 3)
    .select();

  if (snoozeError) {
    console.error("profile-reminder-action: błąd zapisu snooze:", snoozeError);
    return json({ status: "error" }, 500, corsHeaders);
  }
  if (!updated || updated.length === 0) {
    return json({ status: "limit" }, 409, corsHeaders);
  }

  return json(
    { status: "snoozed", next_at: nextAt.toISOString(), snoozes_left: 3 - (reminder.snooze_count + 1) },
    200,
    corsHeaders,
  );
});
