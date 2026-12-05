-- Playbook: remove the photo files of products that no longer exist.
--
-- Why: on 2 Dec 2026 the owner had 271 designs (32 SKU series) deleted from
-- Playbook and the store. That delete ran in the database, which can remove
-- rows but not files: 1,529 photo files (about 1.2 GB) stayed in the
-- playbook-products bucket, shown by nothing. On 5 Dec the owner said
-- "Delete images". A file can only be removed through the Storage API, which
-- the pb-products function already uses when a product is deleted in the app.
--
-- What this adds: pb_purge_deleted_photos(p_dry_run, p_batch, p_max_batches).
-- It finds the files that belong to no product —
--   * in the playbook-products bucket, directly in a product's folder
--     (<product id>/<file>),
--   * whose product id is not in pb_products,
--   * that no pb_product_images row names,
--   * uploaded more than a day ago (nothing still being taken in) —
-- and posts them, p_batch at a time and at most p_max_batches batches per
-- call, to the function's purge_deleted_photos action with the worker's
-- shared secret (the trigger_pb_worker pattern). The function checks every
-- path again before it removes anything. A dry run (the default) only counts.
-- The answers land in net._http_response under the returned request ids.
--
-- No grants: it is run by hand from the SQL editor, never by the app.

create or replace function public.pb_purge_deleted_photos(p_dry_run boolean default true, p_batch integer default 100, p_max_batches integer default 5)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_secret text; v_paths text[]; v_found integer; v_ids bigint[] := '{}'; v_i integer := 1; v_n integer;
begin
  if p_batch is null or p_batch < 1 or p_batch > 200 then raise exception 'p_batch must be between 1 and 200'; end if;
  if p_max_batches is null or p_max_batches < 1 or p_max_batches > 50 then raise exception 'p_max_batches must be between 1 and 50'; end if;
  with o as materialized (
    select name, split_part(name, '/', 1) as folder from storage.objects
    where bucket_id = 'playbook-products'
      and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
      and created_at < now() - interval '1 day'
  ), p as materialized (select id::text as id from pb_products),
  i as materialized (select distinct path from pb_product_images where path is not null),
  gone as (
    select o.name from o left join p on p.id = o.folder left join i on i.path = o.name
    where p.id is null and i.path is null
  )
  select count(*), coalesce(array_agg(name order by name), '{}') into v_found, v_paths from gone;
  v_n := least(v_found, p_batch * p_max_batches);
  if v_n = 0 then return jsonb_build_object('found', 0, 'sent', 0, 'batches', 0, 'dry_run', p_dry_run, 'request_ids', '[]'::jsonb); end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'pb_worker_secret';
  if v_secret is null then raise exception 'pb_worker_secret missing from vault'; end if;
  while v_i <= v_n loop
    v_ids := v_ids || net.http_post(
      url := 'https://ulphprdnswznfztawbvg.supabase.co/functions/v1/pb-products',
      headers := jsonb_build_object('content-type', 'application/json', 'x-sync-secret', v_secret),
      body := jsonb_build_object('action', 'purge_deleted_photos', 'dry_run', coalesce(p_dry_run, true), 'paths', to_jsonb(v_paths[v_i : least(v_i + p_batch - 1, v_n)])),
      timeout_milliseconds := 120000);
    v_i := v_i + p_batch;
  end loop;
  return jsonb_build_object('found', v_found, 'sent', v_n, 'batches', cardinality(v_ids), 'dry_run', coalesce(p_dry_run, true), 'request_ids', to_jsonb(v_ids));
end $function$;

revoke all on function public.pb_purge_deleted_photos(boolean, integer, integer) from public, anon, authenticated;
