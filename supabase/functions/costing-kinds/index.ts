// costing-kinds — labels costing sub-components the app's own rules could
// not place (owner, 27 Dec 2026: "AI predicts sub component and labels it").
// The app first uses the owner's own earlier labels, the purchase orders and
// job work orders, and the words in the name (costingKinds.ts); only names
// none of those recognise come here. Each gets ONE of fabric / material /
// jobwork, or nothing when the model cannot tell. The owner can change every
// label on the sheet; nothing is written here. The Anthropic key comes from
// app_secrets (Settings → Listing AI), never from the client. The model and
// effort are the owner's choice in Settings → Listing AI → "Costing labels"
// (app_settings.costing_kinds_ai); Haiku at low effort when none is saved.
const ALLOWED_ORIGINS = ['https://dailyoffice.aryadesigns.co.in', 'http://localhost:5173', 'http://localhost:4173'];
function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
}
const json = (body: unknown, req: Request, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'content-type': 'application/json' } });
const fail = (status: number, error: string, req: Request) => json({ ok: false, error }, req, status);

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_SVC = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const svcHeaders = { apikey: SB_SVC, authorization: `Bearer ${SB_SVC}` };
const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'];
// A choice saved for an older model runs as the same tier's current one.
const LEGACY: Record<string, string> = { 'claude-sonnet-5-5': 'claude-sonnet-5-6', 'claude-opus-5-5': 'claude-opus-5-6' };
const EFFORTS = ['', 'low', 'medium', 'high'];
const KINDS = ['fabric', 'material', 'jobwork'];
const MAX_NAMES = 30;

async function getSecret(key: string): Promise<string | null> {
  const r = await fetch(`${SB_URL}/rest/v1/app_secrets?key=eq.${encodeURIComponent(key)}&select=value`, { headers: svcHeaders });
  if (!r.ok) return null;
  const rows = await r.json().catch(() => []);
  return rows?.[0]?.value ?? null;
}

/** The owner's model and effort choice; anything unknown falls back to Haiku, low. */
async function choice(): Promise<{ model: string; effort: string }> {
  const r = await fetch(`${SB_URL}/rest/v1/app_settings?key=eq.costing_kinds_ai&select=value`, { headers: svcHeaders });
  const v = r.ok ? ((await r.json().catch(() => []))?.[0]?.value ?? {}) : {};
  const model = LEGACY[v.model] || v.model;
  return { model: MODELS.includes(model) ? model : MODELS[0], effort: EFFORTS.includes(v.effort) ? v.effort : 'low' };
}

async function caller(req: Request): Promise<{ id: string; role: string } | null> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { authorization: `Bearer ${token}`, apikey: SB_SVC } });
  if (!u.ok) return null;
  const user = await u.json().catch(() => null);
  if (!user?.id) return null;
  const p = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${user.id}&select=role,is_active`, { headers: svcHeaders });
  const prof = (await p.json().catch(() => []))?.[0];
  if (!prof || prof.is_active === false) return null;
  return { id: user.id, role: prof.role ?? '' };
}

const SYSTEM = `You label the lines of a product costing sheet for an Indian women's ethnic-wear workshop (lehengas, blouses, dupattas, sarees).
Each line is one cost of making a piece. Give each line exactly one label:
- fabric: cloth bought by the metre or yard (georgette, net, silk, lining, tissue, printed cloth).
- material: trims and other things bought (lace, latkan, tassels, zip, thread, buttons, cups, canvas, can-can, packing bags, tags, stones).
- jobwork: work or labour done on the piece by someone (stitching, cutting, ironing, embroidery, handwork, printing, dyeing, washing, fusing).
Use the name first, then the unit and supplier. If you truly cannot tell, give unknown. Answer only with the JSON.`;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['labels'],
  properties: { labels: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'kind'],
    properties: { name: { type: 'string' }, kind: { type: 'string', enum: [...KINDS, 'unknown'] } } } } },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return fail(405, 'POST only', req);
  const body = await req.json().catch(() => null);
  const who = await caller(req);
  if (!who) return fail(403, 'Sign in to label costing lines', req);
  const raw = Array.isArray(body?.lines) ? body.lines : [];
  const lines = raw.slice(0, MAX_NAMES).map((l: Record<string, unknown>) => ({
    name: String(l?.name ?? '').trim().slice(0, 60), unit: String(l?.unit ?? '').trim().slice(0, 12), supplier: String(l?.supplier ?? '').trim().slice(0, 40),
  })).filter((l: { name: string }) => l.name);
  if (!lines.length) return json({ ok: true, kinds: {} }, req);
  const apiKey = await getSecret('anthropic_api_key');
  if (!apiKey) return fail(400, 'No Anthropic API key — an admin can add one in Settings → Listing AI', req);
  const { model, effort } = await choice();
  const user = 'Label these lines:\n' + lines.map((l: { name: string; unit: string; supplier: string }) => `- ${JSON.stringify(l.name)} · unit ${l.unit || '?'} · supplier ${l.supplier || '?'}`).join('\n');
  // Sonnet and Opus get the server-side refusal fallback, as in listing-ai (Haiku has none).
  const fallback = model !== MODELS[0];
  const init: RequestInit = {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', ...(fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
    body: JSON.stringify({ model, max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content: user }],
      output_config: { ...(effort ? { effort } : {}), format: { type: 'json_schema', schema: SCHEMA } }, ...(fallback ? { fallbacks: 'default' } : {}) }),
  };
  // Sonnet 5.6 and Opus 5.6 can answer "schema_enforcement_failed" (the reply never
  // matched the schema and may be cut short): it is dropped and sent once more.
  let r = await fetch('https://api.anthropic.com/v1/messages', init);
  let data = await r.json().catch(() => ({}));
  if (data?.stop_reason === 'schema_enforcement_failed') {
    r = await fetch('https://api.anthropic.com/v1/messages', init);
    data = await r.json().catch(() => ({}));
  }
  if (r.status === 401) return fail(400, 'The Anthropic API key was rejected — update it in Settings → Listing AI', req);
  if (r.status === 429) return fail(429, 'Anthropic rate limit hit — try again in a minute', req);
  if (r.status >= 400) return fail(502, String(data?.error?.message || `Anthropic API error (${r.status})`), req);
  if (data?.stop_reason === 'refusal') return fail(502, 'The AI declined to label these lines — pick the labels on the sheet', req);
  if (data?.stop_reason === 'max_tokens' || data?.stop_reason === 'schema_enforcement_failed') return fail(502, 'The AI answer came back incomplete — pick the labels on the sheet, or save again', req);
  const text = (data?.content || []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
  let parsed: { labels?: { name?: unknown; kind?: unknown }[] } = {};
  try { parsed = JSON.parse(text); } catch { return fail(502, 'The model returned nothing usable', req); }
  // Only names that were asked about, and only the three labels.
  const asked = new Set(lines.map((l: { name: string }) => l.name.toUpperCase()));
  const kinds: Record<string, string> = {};
  for (const l of parsed.labels ?? []) {
    const name = String(l?.name ?? '').trim().toUpperCase();
    if (asked.has(name) && KINDS.includes(String(l?.kind))) kinds[name] = String(l.kind);
  }
  return json({ ok: true, kinds }, req);
});
