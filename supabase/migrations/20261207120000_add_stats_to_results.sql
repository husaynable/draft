-- Persist per-pick scoring action breakdown (minutes & stats_json) in `results`
-- so finalized gameweeks display the exact same point-scoring actions as live view.
BEGIN;

ALTER TABLE public.results
  ADD COLUMN IF NOT EXISTS minutes integer,
  ADD COLUMN IF NOT EXISTS stats_json jsonb;

-- Backfill already-processed picks that already have a live_pick_points snapshot
UPDATE public.results r
SET
  minutes = l.minutes,
  stats_json = l.stats_json
FROM public.live_pick_points l
WHERE r.pick_id = l.pick_id
  AND r.stats_json IS NULL;

CREATE OR REPLACE VIEW public.all_results_history AS
 SELECT p.name,
    p.club,
    p.photo_url,
    p.positions,
    r.points,
    r.owner,
    r.gameweek,
    r.pick_order,
    r."position",
    r.is_captain,
    r.price,
    r.season,
    r.minutes,
    r.stats_json
   FROM (players p
     JOIN results r ON (((p.name = r.player) AND (p.season = r.season))))
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    p.positions,
    r.points,
    pi.owner,
    pi.gameweek,
    pi.pick_order,
    pi."position",
    pi.is_captain,
    pi.price,
    pi.season,
    r.minutes,
    r.stats_json
   FROM ((players p
     JOIN picks pi ON (((p.name = pi.player) AND (p.season = pi.season))))
     LEFT JOIN results r ON ((pi.id = r.pick_id)));

CREATE OR REPLACE VIEW public.all_results_v2 AS
 SELECT p.name,
    p.club,
    p.photo_url,
    p.positions,
    r.points,
    r.owner,
    r.gameweek,
    r.pick_order,
    r."position",
    r.is_captain,
    r.price,
    r.season,
    r.minutes,
    r.stats_json
   FROM (players p
     JOIN results r ON (((p.name = r.player) AND (p.season = r.season))))
  WHERE (r.season = '2026-2027'::text)
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    p.positions,
    r.points,
    pi.owner,
    pi.gameweek,
    pi.pick_order,
    pi."position",
    pi.is_captain,
    pi.price,
    pi.season,
    r.minutes,
    r.stats_json
   FROM ((players p
     JOIN picks pi ON (((p.name = pi.player) AND (p.season = pi.season))))
     LEFT JOIN results r ON ((pi.id = r.pick_id)))
  WHERE (pi.season = '2026-2027'::text);

COMMIT;
