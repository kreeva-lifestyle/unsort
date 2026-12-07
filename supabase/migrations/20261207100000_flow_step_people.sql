-- Flow: several people on one step.
--
-- Why: owner, 2026-12-07. A batch of 24 pieces is often stitched by two or
-- three tailors, but a step could only carry one name (`assignee`), so the
-- only way was one Stitching step per tailor. The owner asked to name several
-- tailors on the same step.
--
-- What: `people` holds the list — [{ "name": "…", "planned": 12, "done": 5 }].
-- An empty list means the step works as before (one name in `assignee`).
-- When the list is used, the app keeps `assignee` as the names joined with
-- ", " (so the canvas, search and old screens still show who) and `qty_done`
-- as the sum of the people's done counts. No new table: the list is small,
-- always read with its step, and never filtered on in SQL — so no index.
-- RLS is already on flow_steps and covers the new column.

alter table public.flow_steps
  add column people jsonb not null default '[]'::jsonb
  constraint flow_steps_people_is_list check (jsonb_typeof(people) = 'array');

comment on column public.flow_steps.people is
  'Several people on one step: [{name, planned, done}]. Empty = single assignee. The app keeps assignee (names joined) and qty_done (sum of done) in step.';
