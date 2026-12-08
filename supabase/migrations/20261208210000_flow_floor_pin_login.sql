-- Flow floor — each person signs in with a phone number and a PIN.
--
-- WHY: owner, 8 Dec 2026 ("Flow users will be able to login via phone number
-- and PIN"). The first version had one shared login on the floor phone and
-- then "tap your name", with no PIN: anyone holding the phone could be anyone
-- (question 1 on the pending list). Now a Flow person is a phone number and a
-- 4-digit PIN that admin sets in Floor setup; they sign in on any phone, and
-- the database lets that sign-in act only as the people who carry that phone
-- number.
--
-- HOW
--   flow_people.phone        the person's 10-digit number. Several rows may
--                            share one number (one man who cuts and also does
--                            QC): the sign-in is the number, and he then picks
--                            which of his names to open.
--   flow_logins              one row per phone number: the PIN (bcrypt, as the
--                            cash PIN), the wrong-try counter, and the auth
--                            account and sessions that belong to it. No client
--                            can read or write this table; only the functions
--                            below touch it.
--   The sign-in itself is the flow-login edge function (service role): it
--   calls flow_login_check(), and only when the PIN is right opens a session
--   on that number's own auth account and records the session with
--   flow_login_bind(). Such an account has NO profile: it is in no user list,
--   it is not staff, and RLS shows it no table. app_is_floor() and
--   flow_floor_person() recognise it by its recorded session.
--
--   Wrong PINs: from the third wrong try in a row the number has to wait
--   (5 s, 10 s, 20 s ... up to 5 minutes, the cash PIN's rule). After ten in
--   a row it is blocked until admin sets a new PIN: a 4-digit PIN that can be
--   tried from anywhere must not be guessable by patience.
--   A new PIN signs every phone of that number out (its sessions are forgotten
--   here, so they stop being recognised at once).
--   A number that no active person carries any more cannot sign in, and its
--   old PIN never comes back: typing that number on a person again asks for a
--   new PIN (flow_person_set_login).
--
--   The earlier idea — a profile with role 'floor' and "tap your name" — is
--   no longer used: app_is_floor() does not look at profiles. The role value
--   stays allowed by profiles_role_check; the app no longer offers it.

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
  user_id uuid unique,                            -- its auth account (auth.users.id), made at the first sign-in
  session_ids uuid[] not null default '{}',       -- the sessions opened with the current PIN (newest first, at most 5)
  last_login_at timestamptz,
  pin_set_by uuid,                                -- the admin or manager who set the PIN (auth.users.id)
  pin_set_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- user_id and pin_set_by are plain ids, not foreign keys: the account's life is the auth service's business,
-- and a sign-in whose account is gone simply gets a new one at its next sign-in.
comment on table public.flow_logins is
  'Flow floor sign-ins, one per phone number: PIN hash, wrong-try counter, auth account and its recognised sessions. Closed to every client; used only by the flow_login_* / flow_person_* functions.';
alter table public.flow_logins enable row level security;
create policy "flow logins are closed" on public.flow_logins for all to authenticated using (false) with check (false);
revoke all on public.flow_logins from anon, authenticated;

-- ── 3. A floor sign-in's account is not a DailyOffice user ──────────────────
-- Unchanged except for the first line: an account stamped flow_login (only the
-- service role can stamp app metadata) gets no profile row.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'flow_login', '') <> '' then return new; end if;
  if exists (select 1 from public.profiles)
     and coalesce(new.raw_app_meta_data ->> 'created_by_admin', '') = ''
     and new.invited_at is null then
    raise exception 'Sign-up is closed. Ask an admin to invite you.' using errcode = '42501';
  end if;
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          case when (select count(*) from public.profiles) = 0 then 'admin' else 'viewer' end);
  return new;
end;
$$;

-- ── 4. Who is a floor sign-in ───────────────────────────────────────────────
-- The caller's account belongs to a phone number, this very session was opened
-- with that number's current PIN, and the number is still on an active person.
create or replace function public.app_is_floor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from flow_logins l
     where l.user_id = (select auth.uid())
       and nullif((select auth.jwt()) ->> 'session_id', '')::uuid = any (l.session_ids)
       and exists (select 1 from flow_people f where f.phone = l.phone and f.is_active)
  )
$$;
revoke all on function public.app_is_floor() from public, anon;
grant execute on function public.app_is_floor() to authenticated, service_role;

-- The person an action is done as. Staff (admin's look at the floor screens)
-- may be any active person; a floor sign-in only the people with its number.
create or replace function public.flow_floor_person(p_person uuid, p_kinds text[])
returns public.flow_people language plpgsql stable security definer set search_path = public as $$
declare v public.flow_people;
begin
  select * into v from flow_people where id = p_person and is_active;
  if not found or not (v.kind = any (p_kinds)) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  if (select public.app_is_staff()) then return v; end if;
  if v.phone is null or not exists (
       select 1 from flow_logins l
        where l.phone = v.phone and l.user_id = (select auth.uid())
          and nullif((select auth.jwt()) ->> 'session_id', '')::uuid = any (l.session_ids)) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function public.flow_floor_person(uuid, text[]) from public, anon, authenticated;

-- The names to choose from: everyone for staff, a sign-in's own names otherwise.
create or replace function public.flow_floor_people()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_staff boolean := (select public.app_is_staff());
begin
  if not (v_staff or (select public.app_is_floor())) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind)
            order by array_position(array['tailor', 'cutting', 'qc', 'stock'], f.kind), lower(f.name)), '[]'::jsonb)
            from flow_people f
           where f.is_active
             and (v_staff or f.phone = (select l.phone from flow_logins l where l.user_id = (select auth.uid()))));
end $$;
revoke all on function public.flow_floor_people() from public, anon;
grant execute on function public.flow_floor_people() to authenticated;

-- ── 5. Admin: a person's phone number and PIN ───────────────────────────────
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
      session_ids = '{}', pin_set_by = excluded.pin_set_by, pin_set_at = now(), updated_at = now();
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

-- ── 6. The check behind the sign-in (the flow-login function only) ──────────
-- Answers ok with the number's account and names, or why not: 'wrong',
-- 'wait' (with the seconds) or 'blocked'. A number nobody has gets the same
-- 'wrong' and about the same work as a wrong PIN.
create or replace function public.flow_login_check(p_phone text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := public.flow_phone(p_phone);
  l public.flow_logins; v_next int; v_wait int;
begin
  select * into l from flow_logins where phone = v_phone for update;
  if not found or not exists (select 1 from flow_people f where f.phone = v_phone and f.is_active) then
    perform extensions.crypt(coalesce(p_pin, ''), extensions.gen_salt('bf', 10));
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  if l.failed_count >= 10 then return jsonb_build_object('ok', false, 'reason', 'blocked'); end if;
  if l.locked_until is not null and l.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'wait', 'seconds', ceil(extract(epoch from (l.locked_until - now())))::int);
  end if;
  if extensions.crypt(coalesce(p_pin, ''), l.pin_hash) = l.pin_hash then
    update flow_logins set failed_count = 0, locked_until = null, last_login_at = now(), updated_at = now() where id = l.id;
    return jsonb_build_object('ok', true, 'phone', v_phone, 'user_id', l.user_id,
      'people', (select jsonb_agg(jsonb_build_object('name', f.name, 'kind', f.kind) order by lower(f.name))
                   from flow_people f where f.phone = v_phone and f.is_active));
  end if;
  v_next := l.failed_count + 1;
  v_wait := case when v_next >= 3 then least(5 * power(2, v_next - 3), 300)::int else 0 end;
  update flow_logins set failed_count = v_next,
         locked_until = case when v_wait > 0 then now() + make_interval(secs => v_wait) end, updated_at = now()
   where id = l.id;
  return jsonb_build_object('ok', false, 'reason', case when v_next >= 10 then 'blocked' else 'wrong' end, 'seconds', v_wait);
end $$;
revoke all on function public.flow_login_check(text, text) from public, anon, authenticated;
grant execute on function public.flow_login_check(text, text) to service_role;

-- The session the function opened after a right PIN: remembered as this
-- number's (the newest five), with the account it belongs to.
create or replace function public.flow_login_bind(p_phone text, p_user uuid, p_session uuid)
returns void language sql security definer set search_path = public as $$
  update flow_logins l
     set user_id = p_user,
         session_ids = (array_prepend(p_session, array_remove(l.session_ids, p_session)))[1:5],
         updated_at = now()
   where l.phone = public.flow_phone(p_phone)
$$;
revoke all on function public.flow_login_bind(text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.flow_login_bind(text, uuid, uuid) to service_role;
