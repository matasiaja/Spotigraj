import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TEST_TO = "info@mattsmok.art";
const EXCLUDED_EMAILS = ["aa@aa.pl"];

const SUBJECT = "Twój profil w Spotigraj czeka na dokończenie";
const TEXT = `Cześć!

Założyłeś/aś konto w Spotigraj i potwierdziłeś/aś adres e-mail – dzięki! Twój profil nie jest jednak jeszcze uzupełniony, więc inni muzycy nie mogą Cię znaleźć.

Dokończenie zajmie kilka minut: zaloguj się na https://spotigraj.app, dodaj imię, instrument, gatunki i miasto, a zaczniemy podsuwać Ci osoby do wspólnego grania.

Jeśli nie chcesz korzystać ze Spotigraj, po prostu zignoruj tę wiadomość – nie będziemy przypominać ponownie.

Do usłyszenia,
Zespół Spotigraj
https://spotigraj.app`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendEmail(to: string) {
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
      text: TEXT,
    }),
  });

  if (!res.ok) {
    throw new Error(await res.text());
  }
}

async function getMissingProfileEmails(admin: ReturnType<typeof createClient>) {
  const { data: profileRows, error: profilesError } = await admin
    .from("profiles")
    .select("id");
  if (profilesError) throw profilesError;

  const profileIds = new Set((profileRows ?? []).map((row: { id: string }) => row.id));
  const excluded = new Set(EXCLUDED_EMAILS.map((e) => e.toLowerCase().trim()));

  const emails: string[] = [];
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;

    const users = data?.users ?? [];
    for (const user of users) {
      if (!user.email_confirmed_at) continue;
      if (profileIds.has(user.id)) continue;
      if (!user.email) continue;
      const normalized = user.email.toLowerCase().trim();
      if (excluded.has(normalized)) continue;
      emails.push(user.email);
    }

    if (users.length < perPage) break;
    page += 1;
  }

  return emails;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const secret = req.headers.get("x-internal-secret");
  if (!WEBHOOK_SECRET || !secret || secret !== WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: { mode?: string; confirm?: string };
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
    try {
      await sendEmail(TEST_TO);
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

  let emails: string[];
  try {
    emails = await getMissingProfileEmails(admin);
  } catch (err) {
    console.error("Query error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (mode === "dry_run") {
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

  for (let i = 0; i < emails.length; i++) {
    const email = emails[i];
    try {
      await sendEmail(email);
      sent.push(email);
    } catch (err) {
      console.error(`Resend error for ${email}:`, err);
      failed.push({ email, error: String(err) });
    }

    if (i < emails.length - 1) {
      await sleep(600);
    }
  }

  return new Response(JSON.stringify({ sent, failed }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
