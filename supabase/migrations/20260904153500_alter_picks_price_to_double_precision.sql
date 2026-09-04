-- Change picks.price to double precision to support decimal values (e.g. 0.7m)
BEGIN;

DROP VIEW IF EXISTS public.all_results_v2;
DROP VIEW IF EXISTS public.all_results_history;

ALTER TABLE public.picks ALTER COLUMN price TYPE double precision;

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
    r.season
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
    pi.season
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
    r.season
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
    pi.season
   FROM ((players p
     JOIN picks pi ON (((p.name = pi.player) AND (p.season = pi.season))))
     LEFT JOIN results r ON ((pi.id = r.pick_id)))
  WHERE (pi.season = '2026-2027'::text);

COMMIT;
