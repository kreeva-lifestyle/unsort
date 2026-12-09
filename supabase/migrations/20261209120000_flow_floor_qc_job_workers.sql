-- Flow floor — the QC phone gets each pipeline's job workers.
--
-- WHY: owner, 9 Dec 2026 ("smart map"): no user, on the floor either, should
-- be able to type a name that can cause trouble later. On the QC phone,
-- "someone else" took a typed name for a job worker or the store. The phone
-- now offers choices instead, and for that it has to know who does the
-- pipeline's job work steps (a linked step carries its order's vendor,
-- migration 20261209110000).
--
-- HOW: flow_floor_load() is the function of migration 20261208190000 with
-- one more key on every pipeline, `workers`: the names on its job work
-- steps, for a QC person only (an empty list for everyone else). Names only.
-- Nothing else in the function changes, and its grants stay as they are
-- (create or replace keeps them).

create or replace function public.flow_floor_load(p_person uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['tailor', 'cutting', 'qc', 'stock']);
  v_key text;
begin
  v_key := lower(btrim(v.name));
  return jsonb_build_object(
    'person', jsonb_build_object('id', v.id, 'name', v.name, 'kind', v.kind),
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'jobs', case v.kind
      when 'tailor' then (select coalesce(jsonb_agg(to_jsonb(j) order by j.seq), '[]'::jsonb) from public.flow_floor_stitch_jobs() j where j.who_key = v_key)
      when 'qc' then (select coalesce(jsonb_agg(to_jsonb(j) order by j.who_key, j.seq), '[]'::jsonb) from public.flow_floor_stitch_jobs() j)
      when 'cutting' then (select coalesce(jsonb_agg(to_jsonb(q) order by q.seq), '[]'::jsonb) from public.flow_floor_cut_queue(v.name) q)
      else '[]'::jsonb end,
    'tailors', case when v.kind = 'qc'
      then (select coalesce(jsonb_agg(f.name order by lower(f.name)), '[]'::jsonb) from flow_people f where f.is_active and f.kind = 'tailor')
      else '[]'::jsonb end,
    'pipelines', coalesce((
      select jsonb_agg(x.j order by x.flow_number) from (
        select p.flow_number, jsonb_build_object(
          'id', p.id, 'flow_number', p.flow_number, 'title', p.title, 'sku', p.sku, 'pieces', p.pieces, 'sizes', p.sizes,
          'status', p.status, 'due_date', p.due_date, 'work_rank', p.work_rank, 'updated_at', p.updated_at,
          'steps', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', s.id, 'kind', s.kind, 'title', s.title, 'status', s.status, 'due_date', s.due_date,
              'notes', case when s.kind in ('cutting', 'stitching', 'qc', 'stock') then s.notes end,
              'qty_planned', s.qty_planned, 'qty_done', s.qty_done, 'unit', s.unit, 'components', s.components,
              'people', case
                when s.kind = 'stitching' and v.kind = 'tailor' then coalesce((select jsonb_agg(c) from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = v_key), '[]'::jsonb)
                when s.kind in ('cutting', 'stitching') then s.people
                else '[]'::jsonb end,
              'stuck', case when s.status = 'blocked' and s.stuck_at is not null
                then jsonb_build_object('reason', s.stuck_reason, 'note', s.stuck_note, 'by', s.stuck_by, 'at', s.stuck_at) end
            ) order by s.x, s.created_at), '[]'::jsonb) from flow_steps s where s.pipeline_id = p.id),
          'edges', (select coalesce(jsonb_agg(jsonb_build_object('from_step', e.from_step, 'to_step', e.to_step)), '[]'::jsonb)
                      from flow_edges e where e.pipeline_id = p.id),
          -- QC only: who does this pipeline's job work steps, so the QC phone can offer them as "who gave it".
          'workers', case when v.kind = 'qc'
            then (select coalesce(jsonb_agg(w.name order by lower(w.name)), '[]'::jsonb)
                    from (select min(btrim(s.assignee)) as name from flow_steps s
                           where s.pipeline_id = p.id and s.kind = 'jobwork' and btrim(coalesce(s.assignee, '')) <> ''
                           group by lower(btrim(s.assignee))) w)
            else '[]'::jsonb end,
          'files', case when v.kind in ('tailor', 'cutting')
            then (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'step_id', a.step_id, 'name', a.name, 'path', a.path, 'type', a.type, 'size', a.size)
                    order by a.created_at desc), '[]'::jsonb) from flow_attachments a
                   where a.pipeline_id = p.id and public.flow_file_on_floor(a.path))
            else '[]'::jsonb end,
          'cuts', case when v.kind = 'cutting'
            then (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'step_id', c.step_id, 'component', c.component, 'size', c.size, 'qty', c.qty,
                    'entry_date', c.entry_date, 'note', c.note, 'entered_by', c.entered_by, 'created_at', c.created_at, 'client_key', c.client_key)
                    order by c.entry_date desc, c.created_at desc), '[]'::jsonb)
                    from flow_cut_entries c where c.pipeline_id = p.id and lower(btrim(coalesce(c.entered_by, ''))) = v_key)
            else '[]'::jsonb end,
          'qc', case when v.kind in ('tailor', 'qc', 'stock')
            then (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'step_id', r.step_id, 'component', r.component, 'giver', r.giver, 'size', r.size,
                    'qty', r.qty, 'entry_date', r.entry_date, 'note', r.note,
                    'entered_by', coalesce(r.entered_by, (select pr.full_name from profiles pr where pr.id = r.created_by)), 'created_at', r.created_at, 'client_key', r.client_key)
                    order by r.entry_date desc, r.created_at desc), '[]'::jsonb)
                    from flow_qc_receipts r where r.pipeline_id = p.id
                     and (v.kind <> 'tailor' or lower(btrim(coalesce(r.giver, ''))) = v_key))
            else '[]'::jsonb end,
          'stock', case when v.kind = 'stock'
            then (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'step_id', t.step_id, 'size', t.size, 'qty', t.qty, 'entry_date', t.entry_date,
                    'note', t.note, 'entered_by', coalesce(t.entered_by, (select pr.full_name from profiles pr where pr.id = t.created_by)), 'created_at', t.created_at, 'client_key', t.client_key)
                    order by t.entry_date desc, t.created_at desc), '[]'::jsonb)
                    from flow_stock_entries t where t.pipeline_id = p.id)
            else '[]'::jsonb end
        ) as j
          from flow_pipelines p
         where (p.status = 'running' or (p.status = 'done' and p.updated_at > now() - interval '45 days'))
           and exists (select 1 from flow_steps s where s.pipeline_id = p.id
                        and s.kind = case v.kind when 'tailor' then 'stitching' when 'cutting' then 'cutting' when 'qc' then 'qc' else 'stock' end
                        and (v.kind <> 'tailor' or exists (select 1 from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = v_key)))
      ) x), '[]'::jsonb)
  );
end $$;
