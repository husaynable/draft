-- 1. Insert missing current season clubs to prevent foreign key errors
INSERT INTO public.clubs (short_name, full_name) VALUES
  ('COV', 'Coventry City'),
  ('HUL', 'Hull City'),
  ('IPS', 'Ipswich Town')
ON CONFLICT (short_name) DO NOTHING;

-- 2. Drop dependent views
DROP VIEW IF EXISTS "public"."player_stats_by_owner_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_by_owner" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_v2" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_gw" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_owner" CASCADE;
DROP VIEW IF EXISTS "public"."all_results" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_history" CASCADE;
DROP VIEW IF EXISTS "public"."unprocessed_players" CASCADE;

-- 3. Update players table schema
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS season text NOT NULL DEFAULT '2026-2027',
  ADD COLUMN IF NOT EXISTS positions text[] NOT NULL DEFAULT '{}';

-- Existing players belong to previous season 2025-2026
UPDATE public.players SET season = '2025-2026' WHERE season = '2026-2027';

-- 4. Update foreign keys and primary keys
ALTER TABLE public.results DROP CONSTRAINT IF EXISTS results_player_fkey;
ALTER TABLE public.results DROP CONSTRAINT IF EXISTS results_season_player_fkey;

ALTER TABLE public.picks DROP CONSTRAINT IF EXISTS picks_player_fkey;
ALTER TABLE public.picks DROP CONSTRAINT IF EXISTS picks_season_player_fkey;

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS players_pkey;
ALTER TABLE public.players ADD CONSTRAINT players_pkey PRIMARY KEY (season, name);

ALTER TABLE public.picks
  ADD CONSTRAINT picks_season_player_fkey
  FOREIGN KEY (season, player)
  REFERENCES public.players (season, name)
  ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE public.results
  ADD CONSTRAINT results_season_player_fkey
  FOREIGN KEY (season, player)
  REFERENCES public.players (season, name)
  ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_players_season_fantasy_id ON public.players (season, fantasy_id);

-- 5. Recreate views with season-aware joins
CREATE OR REPLACE VIEW "public"."all_results_history" AS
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
     JOIN results r ON ((p.name = r.player AND p.season = r.season)))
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
     JOIN picks pi ON ((p.name = pi.player AND p.season = pi.season)))
     LEFT JOIN results r ON ((pi.id = r.pick_id)));

CREATE OR REPLACE VIEW "public"."unprocessed_players" AS
 SELECT gw.gameweek,
    gw.season,
    p.player,
    p.is_captain,
    pl.fantasy_id,
    p.id AS pick_id
   FROM ((gameweeks gw
     JOIN picks p ON ((p.season = gw.season AND p.gameweek = gw.gameweek)))
     JOIN players pl ON ((pl.name = p.player AND pl.season = p.season)))
  WHERE ((gw.season = '2026-2027') AND (gw.last_gameday < CURRENT_DATE) AND (gw.is_processed = false) AND (NOT (p.id IN ( SELECT results.pick_id
           FROM results
          WHERE (results.pick_id IS NOT NULL)))));

CREATE OR REPLACE VIEW "public"."all_results" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player AND p.season = r.season)))
   WHERE r.season = '2026-2027'
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.id,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player AND p.season = pi.season)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

CREATE OR REPLACE VIEW "public"."all_results_with_owner" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.owner,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player AND p.season = r.season)))
   WHERE r.season = '2026-2027'
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.id,
    pi.owner,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player AND p.season = pi.season)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

CREATE OR REPLACE VIEW "public"."all_results_with_gw" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.owner,
    r.gameweek,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player AND p.season = r.season)))
   WHERE r.season = '2026-2027'
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.id,
    pi.owner,
    pi.gameweek,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player AND p.season = pi.season)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

CREATE OR REPLACE VIEW "public"."all_results_v2" AS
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
     JOIN results r ON ((p.name = r.player AND p.season = r.season)))
   WHERE r.season = '2026-2027'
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
     JOIN picks pi ON ((p.name = pi.player AND p.season = pi.season)))
     LEFT JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

CREATE OR REPLACE VIEW "public"."player_stats" AS
 SELECT name,
    club,
    photo_url,
    sum(points) AS total_points,
    count(id) AS total_picks,
    avg(points) AS avg_points
   FROM all_results r
  GROUP BY name, club, photo_url;

CREATE OR REPLACE VIEW "public"."player_stats_v2" AS
 SELECT name,
    club,
    photo_url,
    sum(points) AS total_points,
    count(id) AS total_picks,
    avg(points) AS avg_points
   FROM all_results r
  GROUP BY name, club, photo_url;

CREATE OR REPLACE VIEW "public"."player_stats_by_owner" AS
 SELECT owner,
    name,
    club,
    photo_url,
    sum(points) AS total_points,
    count(id) AS total_picks,
    avg(points) AS avg_points
   FROM all_results_with_owner r
  GROUP BY owner, name, club, photo_url;

CREATE OR REPLACE VIEW "public"."player_stats_by_owner_v2" AS
 SELECT owner,
    name,
    club,
    photo_url,
    sum(points) AS total_points,
    count(id) AS total_picks,
    avg(points) AS avg_points
   FROM all_results_with_owner r
  GROUP BY owner, name, club, photo_url;
