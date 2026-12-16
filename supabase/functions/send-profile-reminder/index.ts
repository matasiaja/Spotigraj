import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TEST_TO = "info@mattsmok.art";
const EXCLUDED_EMAILS = ["aa@aa.pl"];

const SUBJECT = "Twój profil w Spotigraj czeka na dokończenie";

function base64UrlEncode(bytes: ArrayBuffer): string {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signUserId(userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(WEBHOOK_SECRET ?? ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`profile-reminder:${userId}`));
  return base64UrlEncode(signature);
}

async function buildEmail(userId: string, canSnooze: boolean): Promise<{ html: string; text: string }> {
  const signature = await signUserId(userId);
  const snoozeUrl = `https://spotigraj.app/przypomnienie.html?u=${userId}&s=${signature}&a=snooze`;
  const stopUrl = `https://spotigraj.app/przypomnienie.html?u=${userId}&s=${signature}&a=stop`;

  const snoozeHtmlBlock = canSnooze
    ? `<p style="margin:0 0 16px;">Nie masz teraz czasu? Możemy przypomnieć Ci za 3 dni.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
<tr>
<td style="border-radius:50px;border:1.5px solid #9D4EDD;">
<a href="${snoozeUrl}" style="display:inline-block;padding:12px 22px;font-weight:bold;color:#9D4EDD;text-decoration:none;border-radius:50px;">PRZYPOMNIJ MI</a>
</td>
<td style="width:12px;">&nbsp;</td>
<td style="border-radius:50px;border:1.5px solid #9D4EDD;">
<a href="${stopUrl}" style="display:inline-block;padding:12px 22px;font-weight:bold;color:#9D4EDD;text-decoration:none;border-radius:50px;">ZIGNORUJ</a>
</td>
</tr>
</table>`
    : `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
<tr><td style="border-radius:50px;border:1.5px solid #9D4EDD;">
<a href="${stopUrl}" style="display:inline-block;padding:12px 22px;font-weight:bold;color:#9D4EDD;text-decoration:none;border-radius:50px;">ZIGNORUJ</a>
</td></tr>
</table>`;

  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="padding:32px 28px;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;font-size:15px;line-height:1.55;">
<p style="margin:0 0 16px;">Cześć!</p>
<p style="margin:0 0 16px;">Założyłeś/aś konto w Spotigraj i potwierdziłeś/aś adres e-mail – dzięki! Twój profil nie jest jednak jeszcze uzupełniony, więc inni muzycy nie mogą Cię znaleźć.</p>
<p style="margin:0 0 24px;">Dokończenie zajmie kilka minut: zaloguj się na <a href="https://spotigraj.app" style="color:#9D4EDD;">spotigraj.app</a>, dodaj imię, instrument, gatunki i miasto, a zaczniemy podsuwać Ci osoby do wspólnego grania.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
<tr><td style="border-radius:50px;background:#9D4EDD;">
<a href="https://spotigraj.app" style="display:inline-block;padding:14px 28px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:50px;">DOKOŃCZ PROFIL</a>
</td></tr>
</table>
${snoozeHtmlBlock}
<p style="margin:0 0 16px;">Jeśli wybierzesz „Zignoruj”, nie wyślemy Ci więcej przypomnień.</p>
<p style="margin:24px 0 0;">Do usłyszenia,<br>Zespół Spotigraj<br><a href="https://spotigraj.app" style="color:#9D4EDD;">spotigraj.app</a></p>
</td></tr>
</table>
</td></tr>
</table>`;

  const snoozeTextBlock = canSnooze
    ? `Nie masz teraz czasu? Możemy przypomnieć Ci za 3 dni.

Przypomnij mi: ${snoozeUrl}
Zignoruj: ${stopUrl}`
    : `Zignoruj: ${stopUrl}`;

  const text = `Cześć!

Założyłeś/aś konto w Spotigraj i potwierdziłeś/aś adres e-mail – dzięki! Twój profil nie jest jednak jeszcze uzupełniony, więc inni muzycy nie mogą Cię znaleźć.

Dokończenie zajmie kilka minut: zaloguj się na https://spotigraj.app, dodaj imię, instrument, gatunki i miasto, a zaczniemy podsuwać Ci osoby do wspólnego grania.

Dokończ profil: https://spotigraj.app

${snoozeTextBlock}

Jeśli wybierzesz „Zignoruj”, nie wyślemy Ci więcej przypomnień.

Do usłyszenia,
Zespół Spotigraj
https://spotigraj.app`;

  return { html, text };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendEmail(to: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Spotigraj <info@spotigraj.app>",
      to: [to],
      subject: SUBJECT,
      html,
      text,
    }),
  });

  if (!res.ok) {
    throw new Error(await res.text());
  }
}

const CUTOFF = new Date("2026-12-16T00:00:00Z");
const DELAY_DAYS = 3;

type Candidate = {
  id: string;
  email: string;
  kind: "new" | "snoozed";
  snoozeCount: number;
  prevNextAt?: string | null;
};

async function getCandidates(admin: ReturnType<typeof createClient>): Promise<Candidate[]> {
  const excluded = new Set(EXCLUDED_EMAILS.map((e) => e.toLowerCase().trim()));
  const maxConfirmedAt = new Date(Date.now() - DELAY_DAYS * 24 * 60 * 60 * 1000);

  const newCandidates: { id: string; email: string }[] = [];
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;

    const users = data?.users ?? [];
    for (const user of users) {
      if (!user.email) continue;
      if (!user.email_confirmed_at) continue;
      const confirmedAt = new Date(user.email_confirmed_at);
      if (confirmedAt < CUTOFF) continue;
      if (confirmedAt > maxConfirmedAt) continue;
      const normalized = user.email.toLowerCase().trim();
      if (excluded.has(normalized)) continue;
      newCandidates.push({ id: user.id, email: user.email });
    }

    if (users.length < perPage) break;
    page += 1;
  }

  let filteredNew = newCandidates;
  if (newCandidates.length > 0) {
    const ids = newCandidates.map((c) => c.id);

    const { data: profileRows, error: profilesError } = await admin
      .from("profiles")
      .select("id")
      .in("id", ids);
    if (profilesError) throw profilesError;
    const profileIds = new Set((profileRows ?? []).map((row: { id: string }) => row.id));

    const { data: reminderRows, error: remindersError } = await admin
      .from("profile_reminders")
      .select("user_id")
      .in("user_id", ids);
    if (remindersError) throw remindersError;
    const reminderIds = new Set((reminderRows ?? []).map((row: { user_id: string }) => row.user_id));

    filteredNew = newCandidates.filter((c) => !profileIds.has(c.id) && !reminderIds.has(c.id));
  }

  const nowIso = new Date().toISOString();
  const { data: snoozedRows, error: snoozedError } = await admin
    .from("profile_reminders")
    .select("user_id, snooze_count, next_at")
    .eq("opted_out", false)
    .not("next_at", "is", null)
    .lte("next_at", nowIso);
  if (snoozedError) throw snoozedError;

  const snoozed: Candidate[] = [];
  if (snoozedRows && snoozedRows.length > 0) {
    const snoozedIds = snoozedRows.map((row: { user_id: string }) => row.user_id);

    const { data: profileRows, error: profilesError } = await admin
      .from("profiles")
      .select("id")
      .in("id", snoozedIds);
    if (profilesError) throw profilesError;
    const profileIds = new Set((profileRows ?? []).map((row: { id: string }) => row.id));

    for (const row of snoozedRows as { user_id: string; snooze_count: number; next_at: string }[]) {
      if (profileIds.has(row.user_id)) continue;

      const { data: userData, error: userError } = await admin.auth.admin.getUserById(row.user_id);
      if (userError || !userData?.user?.email) continue;
      const normalized = userData.user.email.toLowerCase().trim();
      if (excluded.has(normalized)) continue;

      snoozed.push({
        id: row.user_id,
        email: userData.user.email,
        kind: "snoozed",
        snoozeCount: row.snooze_count,
        prevNextAt: row.next_at,
      });
    }
  }

  const newList: Candidate[] = filteredNew.map((c) => ({ id: c.id, email: c.email, kind: "new", snoozeCount: 0 }));

  return [...newList, ...snoozed];
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const secret = req.headers.get("x-internal-secret");
  if (!WEBHOOK_SECRET || !secret || secret !== WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: { mode?: string; confirm?: string; test_user_id?: string };
  try {
    payload = await req.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const mode = payload.mode;

  if (mode !== "dry_run" && mode !== "test" && mode !== "send") {
    return new Response("Bad request", { status: 400 });
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  if (mode === "test") {
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let testUserId = "00000000-0000-0000-0000-000000000000";
    if (payload.test_user_id !== undefined) {
      if (typeof payload.test_user_id !== "string" || !UUID_RE.test(payload.test_user_id)) {
        return new Response("Bad request", { status: 400 });
      }
      testUserId = payload.test_user_id;
    }

    try {
      const { html, text } = await buildEmail(testUserId, true);
      await sendEmail(TEST_TO, html, text);
      return new Response(JSON.stringify({ sent: TEST_TO }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err) {
      console.error("Resend error:", err);
      return new Response(JSON.stringify({ error: String(err) }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  let candidates: Candidate[];
  try {
    candidates = await getCandidates(admin);
  } catch (err) {
    console.error("Query error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (mode === "dry_run") {
    const emails = candidates.map((c) => c.email);
    return new Response(JSON.stringify({ count: emails.length, emails }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // mode === "send"
  if (payload.confirm !== "WYSLIJ") {
    return new Response("Bad request", { status: 400 });
  }

  const sent: string[] = [];
  const failed: { email: string; error: string }[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    let reserved = false;

    if (candidate.kind === "new") {
      const { data: inserted, error: insertError } = await admin
        .from("profile_reminders")
        .upsert({ user_id: candidate.id }, { onConflict: "user_id", ignoreDuplicates: true })
        .select();

      if (insertError) {
        console.error(`Reservation error for ${candidate.email}:`, insertError);
        failed.push({ email: candidate.email, error: String(insertError) });
        if (i < candidates.length - 1) await sleep(600);
        continue;
      }
      reserved = Boolean(inserted && inserted.length > 0);
    } else {
      const nowIso = new Date().toISOString();
      const { data: updated, error: updateError } = await admin
        .from("profile_reminders")
        .update({ next_at: null, sent_at: nowIso, updated_at: nowIso })
        .eq("user_id", candidate.id)
        .eq("opted_out", false)
        .lte("next_at", nowIso)
        .select();

      if (updateError) {
        console.error(`Reservation error for ${candidate.email}:`, updateError);
        failed.push({ email: candidate.email, error: String(updateError) });
        if (i < candidates.length - 1) await sleep(600);
        continue;
      }
      reserved = Boolean(updated && updated.length > 0);
    }

    if (!reserved) {
      if (i < candidates.length - 1) await sleep(600);
      continue;
    }

    try {
      const canSnooze = candidate.snoozeCount < 3;
      const { html, text } = await buildEmail(candidate.id, canSnooze);
      await sendEmail(candidate.email, html, text);
      sent.push(candidate.email);
    } catch (err) {
      console.error(`Resend error for ${candidate.email}:`, err);
      failed.push({ email: candidate.email, error: String(err) });
      if (candidate.kind === "new") {
        await admin.from("profile_reminders").delete().eq("user_id", candidate.id);
      } else {
        await admin.from("profile_reminders").update({ next_at: candidate.prevNextAt ?? null }).eq("user_id", candidate.id);
      }
    }

    if (i < candidates.length - 1) {
      await sleep(600);
    }
  }

  return new Response(JSON.stringify({ sent, failed }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
