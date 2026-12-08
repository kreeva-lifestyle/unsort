// flow-files Edge Function — links to open the files on a Flow floor person's
// jobs (a size chart, a cutting layout, the design photo admin attached).
//
// POST { token, person, paths: string[] } →
//   { ok: true, urls: { [path]: link, good for one hour } } or
//   { ok: false, reason: 'signed_out' | 'not_allowed' | 'bad_request' | 'error' }
//
// A floor phone signs in with a phone number and a PIN and holds a pass, not
// an account (migration 20261208210000_flow_floor_pin_login), so it cannot ask
// Storage for a private file itself. The floor's door — flow_floor_call(pass,
// 'files') — answers which of the asked paths are files on that person's own
// jobs. Only those are signed here, with the service role; a path that is not
// theirs is simply not in the answer.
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, reason: 'bad_request' }, 405);
  try {
    const body = await req.json().catch(() => null);
    const token = typeof body?.token === 'string' ? body.token : '';
    const person = typeof body?.person === 'string' ? body.person : '';
    const asked: string[] = Array.isArray(body?.paths) ? body.paths.filter((p: unknown) => typeof p === 'string' && p.length > 0 && p.length <= 300) : [];
    const paths = [...new Set(asked)].slice(0, 60);
    if (!/^[0-9a-f]{64}$/.test(token) || !UUID.test(person)) return json({ ok: false, reason: 'bad_request' }, 400);
    if (paths.length === 0) return json({ ok: true, urls: {} });

    const url = Deno.env.get('SUPABASE_URL')!;
    // The door is asked as a signed-out caller, exactly as the phone itself asks it.
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, noSession);
    const { data, error } = await anon.rpc('flow_floor_call', { p_token: token, p_action: 'files', p_args: { person, paths } });
    if (error) {
      const reason = error.message === 'floor:signed_out' ? 'signed_out' : error.message === 'floor:not_allowed' ? 'not_allowed' : 'error';
      return json({ ok: false, reason }, reason === 'error' ? 500 : 200);
    }
    const theirs: string[] = Array.isArray(data?.paths) ? data.paths.filter((p: unknown) => typeof p === 'string') : [];
    if (theirs.length === 0) return json({ ok: true, urls: {} });

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, noSession);
    const { data: signed, error: signErr } = await admin.storage.from('flow-files').createSignedUrls(theirs, 3600);
    if (signErr) return json({ ok: false, reason: 'error' }, 500);
    const urls: Record<string, string> = {};
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
    return json({ ok: true, urls });
  } catch {
    return json({ ok: false, reason: 'error' }, 500);
  }
});
