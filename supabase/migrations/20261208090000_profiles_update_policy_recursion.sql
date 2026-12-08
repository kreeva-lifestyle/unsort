-- WHY: since the profiles SELECT policy became "own row, or everyone's for
-- active staff" (security_audit_fixes, early Nov 2026), EVERY update of a
-- profile from the app failed with
--   42P17 infinite recursion detected in policy for relation "profiles"
-- — turning a user on or off, changing a role or module access (Settings >
-- Users), saving one's own phone or quick chips, clearing the own cash PIN.
-- Reported by the owner on 8 Dec 2026 ("unable to disable user").
--
-- Cause: both UPDATE policies on profiles read profiles in plain
-- sub-selects. Postgres applies the table's SELECT policy to such a
-- sub-select; once that policy contains any sub-select of its own (the
-- "(select auth.uid())" / "(select app_is_staff())" wrappers are enough) the
-- rewriter meets profiles inside profiles' own policy and stops. While the
-- SELECT policy was USING (true) the same UPDATE policies worked.
--
-- Fix: the same checks, read through SECURITY DEFINER helpers (owned by
-- postgres, which bypasses RLS — the pattern app_is_staff() already uses in
-- the SELECT policy), so no profiles policy mentions profiles itself.
--
-- Rules, unchanged:
--   * an admin may update any profile row;
--   * everyone may update their own row, but not its role, is_active or
--     module_access (pinned to the saved values). The two BEFORE UPDATE
--     triggers (check_profile_admin_fields, protect_profile_self_service)
--     keep guarding the same fields.
-- Two deliberate differences:
--   * "admin" now also requires is_active is not false, as app_is_staff()
--     and confirm_user_email() do: a switched-off admin whose token has not
--     expired yet can no longer edit profiles or switch himself back on;
--   * the policies are TO authenticated (were TO public). anon has no
--     privilege on profiles at all (security_lockdown) and the helpers are
--     executable by authenticated only.
--
-- Verified before applying, in one rolled-back block acting as each kind of
-- user: an admin switches a manager off and on, changes role and module
-- access and edits the own row; a manager edits own phone and chips, cannot
-- change own role / is_active / module_access (with the triggers on, and with
-- them off so only the policy is left) and cannot touch another row; a
-- switched-off admin and an account with no profile update nothing.

create or replace function public.app_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = (select auth.uid())
      and p.is_active is not false
      and p.role = 'admin'
  )
$$;
revoke all on function public.app_is_admin() from public, anon;
grant execute on function public.app_is_admin() to authenticated, service_role;

-- True when the caller's SAVED role, is_active and module_access equal the
-- values passed in (the new row's). STABLE: it reads with the calling
-- statement's snapshot, i.e. the row as it was before this UPDATE.
create or replace function public.app_own_admin_fields_unchanged(p_role text, p_is_active boolean, p_module_access jsonb)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = (select auth.uid())
      and p.role is not distinct from p_role
      and p.is_active is not distinct from p_is_active
      and p.module_access is not distinct from p_module_access
  )
$$;
revoke all on function public.app_own_admin_fields_unchanged(text, boolean, jsonb) from public, anon;
grant execute on function public.app_own_admin_fields_unchanged(text, boolean, jsonb) to authenticated, service_role;

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile" on public.profiles
  for update to authenticated
  using ((select public.app_is_admin()))
  with check ((select public.app_is_admin()));

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check (
    (select auth.uid()) = id
    and public.app_own_admin_fields_unchanged(role, is_active, module_access)
  );
