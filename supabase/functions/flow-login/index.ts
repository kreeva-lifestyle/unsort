// flow-login Edge Function — the Flow floor sign-in: a phone number and a PIN
// (owner, 8 Dec 2026: "Flow users will be able to login via phone number and
// PIN").
//
// A Flow person (tailor, cutting master, QC, ready stock) has no email and no
// password. Admin gives them a phone number and a 4-digit PIN in Flow → Floor
// setup. This function is the only way in:
//   1. the database checks the PIN (flow_login_check: bcrypt, a growing wait
//      after wrong tries, blocked after ten in a row);
//   2. only when it is right, a session is opened on that number's own auth
//      account and handed to the phone;
//   3. the session is recorded (flow_login_bind). The database recognises a
//      floor sign-in by its recorded session, and a new PIN forgets them all.
//
// The account is made here at the first sign-in and stamped
// app_metadata.flow_login: handle_new_user then gives it no profile, so it is
// in no user list and RLS shows it no table. Its email (not a real mailbox;
// nothing is ever sent to it) and its password are derived from the number
// with the service-role key and never leave this function, so nobody can sign
// in to it except through the PIN.
//
// Answers: { ok: true, access_token, refresh_token, people } or
// { ok: false, reason: 'wrong' | 'wait' | 'blocked' | 'error', seconds }.
// A number nobody has and a wrong PIN get the same 'wrong'.
//
// Deployed with verify_jwt: true — the caller sends the public anon key, as
// every signed-out request from the app does. The service-role key never
// leaves this function.
//
// Source of truth: deploy via Supabase MCP deploy_edge_function (verify_jwt on).

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// Where the accounts' made-up addresses live: a reserved name that can never be a real mailbox.
const EMAIL_DOMAIN = 'floor.dailyoffice.invalid';

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
async function mac(key: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
}

/** The session id inside an access token (its payload is plain base64url JSON). */
function sessionOf(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
    return typeof payload.session_id === 'string' ? payload.session_id : null;
  } catch { return null; }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, reason: 'error' }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    let phone = String(body?.phone ?? '').replace(/\D/g, '');
    if (/^91\d{10}$/.test(phone) || /^0\d{10}$/.test(phone)) phone = phone.slice(-10);
    const pin = String(body?.pin ?? '').trim();
    // A malformed number or PIN gets the answer a wrong one gets, without a trip to the database.
    if (!/^\d{10}$/.test(phone) || !/^\d{4}$/.test(pin)) return json({ ok: false, reason: 'wrong', seconds: 0 });

    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(url, serviceKey, quiet);

    const { data: chk, error: chkErr } = await admin.rpc('flow_login_check', { p_phone: phone, p_pin: pin });
    if (chkErr || !chk) return json({ ok: false, reason: 'error' }, 500);
    if (!chk.ok) return json({ ok: false, reason: chk.reason ?? 'wrong', seconds: chk.seconds ?? 0 });

    // The PIN is right: open a session on this number's account.
    const email = `floor-${(await mac(serviceKey, 'flow-floor-email:' + phone)).slice(0, 24)}@${EMAIL_DOMAIN}`;
    const password = await mac(serviceKey, 'flow-floor-password:' + phone);
    const signIn = () => createClient(url, anonKey, quiet).auth.signInWithPassword({ email, password });

    let signed = await signIn();
    if (signed.error) {
      // The first sign-in for this number: make its account. If the account is there but its password is not this
      // one (the service key was changed), set it again.
      const made = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { flow_login: true } });
      if (made.error && chk.user_id) await admin.auth.admin.updateUserById(chk.user_id, { password });
      signed = await signIn();
    }
    const session = signed.data?.session;
    const sessionId = session ? sessionOf(session.access_token) : null;
    if (signed.error || !session || !sessionId) return json({ ok: false, reason: 'error' }, 500);

    const { error: bindErr } = await admin.rpc('flow_login_bind', { p_phone: phone, p_user: session.user.id, p_session: sessionId });
    if (bindErr) return json({ ok: false, reason: 'error' }, 500);

    return json({ ok: true, access_token: session.access_token, refresh_token: session.refresh_token, people: chk.people ?? [] });
  } catch (_e) {
    return json({ ok: false, reason: 'error' }, 500);
  }
});
