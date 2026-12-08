-- Flow floor — each person signs in with a phone number and a PIN.
--
-- WHY: owner, 8 Dec 2026 ("Flow users will be able to login via phone number
-- and PIN"). The first version had one shared login on the floor phone and
-- then "tap your name", with no PIN: anyone holding the phone could be anyone
-- (question 1 on the pending list). Now a Flow person is a phone number and a
-- 4-digit PIN that admin sets in Floor setup; they sign in on any phone.
--
-- A floor phone gets NO database account. A first design gave each number its
-- own auth account; its trial showed that any signed-in account, even one
-- with no profile, can read most business tables through the API (inventory,
-- buyer leads, the audit log ...), because those tables are open to every
-- signed-in user by design. So the floor stays signed out: a right PIN buys a
-- pass (a long random token, kept here only as its hash), and the pass is good
-- for one thing — flow_floor_call(), which runs a floor action as one of the
-- people who carry that phone number. Nothing else in the project opens with
-- it.
--
-- HOW
--   flow_people.phone        the person's 10-digit number. Several rows may
--                            share one number (one man who cuts and also does
--                            QC): the sign-in is the number, and he then picks
--                            which of his names to open.
--   flow_logins              one row per phone number: the PIN (bcrypt, as the
--                            cash PIN), the wrong-try counter, and the hashes
--                            of the passes handed out with the current PIN
--                            (the newest five). No client can read or write
--                            this table; only the functions below touch it.
--   flow_floor_login()       number + PIN -> a pass and the number's names.
--   flow_floor_call()        pass + action -> the floor action, done as one
--                            of the number's own names. It marks the request
--                            with the person it acts for; flow_floor_person()
--                            lets that person through, and staff (admin's look
--                            at the floor screens) as before. A profile with
--                            the role 'floor' no longer opens anything.
--   Both are callable signed out: they are the floor's only door, and each
--   checks what it is handed.
--
--   Wrong PINs: from the third wrong try in a row the number has to wait
--   (5 s, 10 s, 20 s ... up to 5 minutes, the cash PIN's rule). After ten in
--   a row it is blocked until admin sets a new PIN: a 4-digit PIN that can be
--   tried from anywhere must not be guessable by patience.
--   A new PIN ends every pass of that number at once.
--   A number that no active person carries cannot sign in, and its old PIN
--   never comes back: typing that number on a person again asks for a new
--   PIN (flow_person_set_login).

-- ── 1. The phone number on a Flow person ────────────────────────────────────
-- "0 98765 43210", "+91 98765 43210" and "9876543210" are the same number.
create or replace function public.flow_phone(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when d ~ '^91[0-9]{10}$' then right(d, 10)
    when d ~ '^0[0-9]{10}$' then right(d, 10)
    else nullif(d, '') end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;
revoke all on function public.flow_phone(text) from public, anon, authenticated;

alter table public.flow_people add column phone text check (phone is null or phone ~ '^[0-9]{10}$');
comment on column public.flow_people.phone is
  'The 10-digit number this person signs in with on the floor screens (with the PIN kept in flow_logins). Null = cannot sign in.';
create index flow_people_phone_idx on public.flow_people (phone) where phone is not null;

-- ── 2. The sign-in for a phone number ───────────────────────────────────────
create table public.flow_logins (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{10}$'),
  pin_hash text not null,
  failed_count int not null default 0,            -- wrong PINs in a row
  locked_until timestamptz,                       -- the wait after a wrong PIN
  tokens text[] not null default '{}',            -- sha256 of the passes handed out with the current PIN (newest first, at most 5)
  last_login_at timestamptz,
  pin_set_by uuid,                                -- the admin or manager who set the PIN (auth.users.id)
  pin_set_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.flow_logins is
  'Flow floor sign-ins, one per phone number: PIN hash, wrong-try counter and the hashes of its passes. Closed to every client; used only by the flow_floor_login / flow_floor_call / flow_person_* functions.';
alter table public.flow_logins enable row level security;
create policy "flow logins are closed" on public.flow_logins for all to authenticated using (false) with check (false);
revoke all on public.flow_logins from anon, authenticated;

create or replace function public.flow_token_hash(p text)
returns text language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'utf8')), 'hex')
$$;
revoke all on function public.flow_token_hash(text) from public, anon, authenticated;

-- ── 3. Who may act as a person ──────────────────────────────────────────────
-- Staff (admin's look at the floor screens) may be any active person. A floor
-- sign-in is let through only as the person flow_floor_call() marked this
-- request with — a setting that lives for one request and that no client can
-- set.
create or replace function public.flow_floor_person(p_person uuid, p_kinds text[])
returns public.flow_people language plpgsql stable security definer set search_path = public as $$
declare v public.flow_people;
begin
  select * into v from flow_people where id = p_person and is_active;
  if not found or not (v.kind = any (p_kinds)) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  if (select public.app_is_staff()) then return v; end if;
  if coalesce(current_setting('flow.floor_person', true), '') = p_person::text then return v; end if;
  raise exception 'floor:not_allowed' using errcode = '42501';
end $$;
revoke all on function public.flow_floor_person(uuid, text[]) from public, anon, authenticated;

-- Everyone on the list, for staff only (a floor sign-in gets its own names from flow_floor_call).
create or replace function public.flow_floor_people()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (select public.app_is_staff()) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind)
            order by array_position(array['tailor', 'cutting', 'qc', 'stock'], f.kind), lower(f.name)), '[]'::jsonb)
            from flow_people f where f.is_active);
end $$;
revoke all on function public.flow_floor_people() from public, anon;
grant execute on function public.flow_floor_people() to authenticated;

-- ── 4. Admin: a person's phone number and PIN ───────────────────────────────
-- One call, so the number and its PIN change together. Admin and managers
-- only (the people who may take a Flow person off the list). A number needs
-- a PIN in the same call unless an active person already signs in with it (a
-- sign-in left behind by someone who no longer carries the number does not
-- count: the old PIN must not come back to life). An empty number takes the
-- person's sign-in away.
create or replace function public.flow_person_set_login(p_person uuid, p_phone text, p_pin text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_phone text := public.flow_phone(p_phone);
  v_pin text := nullif(btrim(coalesce(p_pin, '')), '');
begin
  if not exists (select 1 from profiles p where p.id = (select auth.uid()) and p.is_active is not false and p.role in ('admin', 'manager')) then
    raise exception 'Only an admin or manager can set a phone number and PIN' using errcode = '42501';
  end if;
  if v_phone is not null and v_phone !~ '^[0-9]{10}$' then raise exception 'flow_login_phone' using errcode = '22023'; end if;
  if v_pin is not null and v_pin !~ '^[0-9]{4}$' then raise exception 'flow_login_pin' using errcode = '22023'; end if;
  if v_pin is not null and v_phone is null then raise exception 'flow_login_phone' using errcode = '22023'; end if;
  if v_phone is not null and v_pin is null and not exists (
       select 1 from flow_logins l
        where l.phone = v_phone
          and exists (select 1 from flow_people f where f.phone = l.phone and f.is_active)) then
    raise exception 'flow_login_pin_needed' using errcode = '22023';
  end if;
  update flow_people set phone = v_phone, updated_at = now() where id = p_person;
  if not found then raise exception 'flow_login_no_person' using errcode = '22023'; end if;
  if v_pin is not null then
    insert into flow_logins (phone, pin_hash, pin_set_by)
    values (v_phone, extensions.crypt(v_pin, extensions.gen_salt('bf', 10)), (select auth.uid()))
    on conflict (phone) do update set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null,
      tokens = '{}', pin_set_by = excluded.pin_set_by, pin_set_at = now(), updated_at = now();
  end if;
end $$;
revoke all on function public.flow_person_set_login(uuid, text, text) from public, anon;
grant execute on function public.flow_person_set_login(uuid, text, text) to authenticated;

-- Add a person, with the number and PIN in the same go when they are given.
-- SECURITY INVOKER: the insert is the caller's own (RLS: active staff).
create or replace function public.flow_person_add(p_name text, p_kind text, p_phone text default null, p_pin text default null)
returns public.flow_people language plpgsql security invoker set search_path = public as $$
declare v public.flow_people;
begin
  insert into flow_people (name, kind) values (btrim(coalesce(p_name, '')), p_kind) returning * into v;
  if nullif(btrim(coalesce(p_phone, '')), '') is not null or nullif(btrim(coalesce(p_pin, '')), '') is not null then
    perform public.flow_person_set_login(v.id, p_phone, p_pin);
    select * into v from flow_people where id = v.id;
  end if;
  return v;
end $$;
revoke all on function public.flow_person_add(text, text, text, text) from public, anon;
grant execute on function public.flow_person_add(text, text, text, text) to authenticated;

-- What staff see of a sign-in: never the PIN, only its state.
create or replace function public.flow_login_status()
returns table (phone text, blocked boolean, locked_until timestamptz, last_login_at timestamptz, pin_set_at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.phone, l.failed_count >= 10, l.locked_until, l.last_login_at, l.pin_set_at
    from flow_logins l
   where (select public.app_is_staff())
     and exists (select 1 from flow_people f where f.phone = l.phone and f.is_active)
$$;
revoke all on function public.flow_login_status() from public, anon;
grant execute on function public.flow_login_status() to authenticated;

-- ── 5. The sign-in: a number and a PIN buy a pass ───────────────────────────
-- Answers ok with the pass and the number's names, or why not: 'wrong',
-- 'wait' (with the seconds) or 'blocked'. A number nobody has gets the same
-- 'wrong' as a wrong PIN.
create or replace function public.flow_floor_login(p_phone text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := public.flow_phone(p_phone);
  l public.flow_logins; v_next int; v_wait int; v_token text;
begin
  select * into l from flow_logins where phone = v_phone for update;
  if not found or not exists (select 1 from flow_people f where f.phone = v_phone and f.is_active) then
    return jsonb_build_object('ok', false, 'reason', 'wrong', 'seconds', 0);
  end if;
  if l.failed_count >= 10 then return jsonb_build_object('ok', false, 'reason', 'blocked', 'seconds', 0); end if;
  if l.locked_until is not null and l.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'wait', 'seconds', ceil(extract(epoch from (l.locked_until - now())))::int);
  end if;
  if extensions.crypt(coalesce(p_pin, ''), l.pin_hash) = l.pin_hash then
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    update flow_logins set failed_count = 0, locked_until = null, last_login_at = now(), updated_at = now(),
           tokens = (array_prepend(public.flow_token_hash(v_token), tokens))[1:5]
     where id = l.id;
    return jsonb_build_object('ok', true, 'token', v_token,
      'people', (select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind)
                   order by array_position(array['tailor', 'cutting', 'qc', 'stock'], f.kind), lower(f.name))
                   from flow_people f where f.phone = v_phone and f.is_active));
  end if;
  v_next := l.failed_count + 1;
  v_wait := case when v_next >= 3 then least(5 * power(2, v_next - 3), 300)::int else 0 end;
  update flow_logins set failed_count = v_next,
         locked_until = case when v_wait > 0 then now() + make_interval(secs => v_wait) end, updated_at = now()
   where id = l.id;
  return jsonb_build_object('ok', false, 'reason', case when v_next >= 10 then 'blocked' else 'wrong' end, 'seconds', v_wait);
end $$;
revoke all on function public.flow_floor_login(text, text) from public;
grant execute on function public.flow_floor_login(text, text) to anon, authenticated;

-- ── 6. The floor's door: a pass and an action ───────────────────────────────
-- 'people' (the pass's own names) · 'load' · 'cut' · 'qc' · 'stock' · 'stuck'
-- · 'files' (which of the asked paths are this person's files) · 'logout'.
-- Every action but 'people' and 'logout' is done as p_args.person, who must
-- carry the pass's number. A pass that is no longer good is answered with
-- 'floor:signed_out'. The pictures of the designs are handed along with the
-- answer, because a signed-out phone cannot look them up itself.
create or replace function public.flow_floor_call(p_token text, p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_hash text := public.flow_token_hash(p_token);
  v_phone text; v_person uuid; v_out jsonb;
  a jsonb := coalesce(p_args, '{}'::jsonb);
begin
  select l.phone into v_phone from flow_logins l
   where v_hash = any (l.tokens) and exists (select 1 from flow_people f where f.phone = l.phone and f.is_active);
  if v_phone is null then raise exception 'floor:signed_out' using errcode = '42501'; end if;

  if p_action = 'logout' then
    update flow_logins set tokens = array_remove(tokens, v_hash), updated_at = now() where phone = v_phone;
    return '{}'::jsonb;
  end if;
  if p_action = 'people' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind)
              order by array_position(array['tailor', 'cutting', 'qc', 'stock'], f.kind), lower(f.name)), '[]'::jsonb)
              from flow_people f where f.is_active and f.phone = v_phone);
  end if;

  select f.id into v_person from flow_people f
   where f.id::text = a->>'person' and f.is_active and f.phone = v_phone;
  if v_person is null then raise exception 'floor:not_allowed' using errcode = '42501'; end if;
  perform set_config('flow.floor_person', v_person::text, true);

  if p_action = 'load' then
    v_out := public.flow_floor_load(v_person);
  elsif p_action = 'cut' then
    v_out := public.flow_floor_cut(p_person => v_person, p_step => (a->>'step')::uuid, p_component => a->>'component',
      p_lots => a->'lots', p_date => (a->>'date')::date, p_key => (a->>'key')::uuid, p_note => a->>'note');
  elsif p_action = 'qc' then
    v_out := public.flow_floor_qc(p_person => v_person, p_step => (a->>'step')::uuid, p_giver => a->>'giver',
      p_components => array(select jsonb_array_elements_text(case when jsonb_typeof(a->'components') = 'array' then a->'components' else '[]'::jsonb end)),
      p_lots => a->'lots', p_date => (a->>'date')::date, p_key => (a->>'key')::uuid, p_note => a->>'note');
  elsif p_action = 'stock' then
    v_out := public.flow_floor_stock(p_person => v_person, p_step => (a->>'step')::uuid,
      p_lots => a->'lots', p_date => (a->>'date')::date, p_key => (a->>'key')::uuid, p_note => a->>'note');
  elsif p_action = 'stuck' then
    v_out := public.flow_floor_stuck(v_person, (a->>'step')::uuid, a->>'reason', a->>'note');
  elsif p_action = 'files' then
    v_out := jsonb_build_object('paths', (
      select coalesce(jsonb_agg(distinct f->>'path'), '[]'::jsonb)
        from jsonb_array_elements(public.flow_floor_load(v_person)->'pipelines') p
        cross join lateral jsonb_array_elements(p->'files') f
       where case when jsonb_typeof(a->'paths') = 'array' then a->'paths' else '[]'::jsonb end ? (f->>'path')));
  else
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  -- The mark is for this call only: nothing that runs after it in the same request may lean on it.
  perform set_config('flow.floor_person', '', true);
  if p_action = 'files' then return v_out; end if;

  return v_out || jsonb_build_object('thumbs', (
    select coalesce(jsonb_agg(jsonb_build_object('sku', t.sku, 'version', t.version)), '[]'::jsonb)
      from sku_thumbs t
     where t.status = 'ok'
       and t.sku in (
         select k.sku from jsonb_array_elements(v_out->'pipelines') p
          cross join lateral (values (upper(btrim(p->>'sku'))), (regexp_replace(upper(btrim(p->>'sku')), '-[0-9A-Z]{1,5}$', ''))) k(sku)
          where coalesce(p->>'sku', '') <> '')));
end $$;
revoke all on function public.flow_floor_call(text, text, jsonb) from public;
grant execute on function public.flow_floor_call(text, text, jsonb) to anon, authenticated;
