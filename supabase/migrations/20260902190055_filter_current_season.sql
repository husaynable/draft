-- 1. Set default season for all future records to '2026-2027'
ALTER TABLE "public"."gameweeks" ALTER COLUMN "season" SET DEFAULT '2026-2027';
ALTER TABLE "public"."picks" ALTER COLUMN "season" SET DEFAULT '2026-2027';
ALTER TABLE "public"."results" ALTER COLUMN "season" SET DEFAULT '2026-2027';

-- 2. Drop existing views to update them for the current season
DROP VIEW IF EXISTS "public"."player_stats_by_owner_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_by_owner" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_owner" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_gw" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_v2" CASCADE;
DROP VIEW IF EXISTS "public"."all_results" CASCADE;
DROP VIEW IF EXISTS "public"."unprocessed_players" CASCADE;

-- 3. Historical views for full access across all seasons via DBMS / SQL Editor
CREATE OR REPLACE VIEW "public"."all_results_history" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.owner,
    r.gameweek,
    r.pick_order,
    r."position",
    r.is_captain,
    r.price,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player)))
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.owner,
    pi.gameweek,
    pi.pick_order,
    pi."position",
    pi.is_captain,
    pi.price,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player)))
     LEFT JOIN results r ON ((pi.id = r.pick_id)));

-- 4. Application views filtered strictly to current season '2026-2027'
-- unprocessed_players for current season only
CREATE OR REPLACE VIEW "public"."unprocessed_players" AS
 SELECT gw.gameweek,
    gw.season,
    p.player,
    p.is_captain,
    pl.fantasy_id,
    p.id AS pick_id
   FROM ((gameweeks gw
     JOIN picks p ON ((p.season = gw.season AND p.gameweek = gw.gameweek)))
     JOIN players pl ON ((pl.name = p.player)))
  WHERE ((gw.season = '2026-2027') AND (gw.last_gameday < CURRENT_DATE) AND (gw.is_processed = false) AND (NOT (p.id IN ( SELECT results.pick_id
           FROM results
          WHERE (results.pick_id IS NOT NULL)))));

-- all_results for current season
CREATE OR REPLACE VIEW "public"."all_results" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player)))
   WHERE r.season = '2026-2027'
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.id,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

-- all_results_with_owner for current season
CREATE OR REPLACE VIEW "public"."all_results_with_owner" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.owner,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player)))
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
     JOIN picks pi ON ((p.name = pi.player)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

-- all_results_with_gw for current season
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
     JOIN results r ON ((p.name = r.player)))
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
     JOIN picks pi ON ((p.name = pi.player)))
     JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

-- all_results_v2 for current season
CREATE OR REPLACE VIEW "public"."all_results_v2" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.owner,
    r.gameweek,
    r.pick_order,
    r."position",
    r.is_captain,
    r.price,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player)))
   WHERE r.season = '2026-2027'
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.owner,
    pi.gameweek,
    pi.pick_order,
    pi."position",
    pi.is_captain,
    pi.price,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player)))
     LEFT JOIN results r ON ((pi.id = r.pick_id)))
   WHERE pi.season = '2026-2027';

-- player_stats and player_stats_v2 (aggregates only from current season)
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

-- player_stats_by_owner and player_stats_by_owner_v2 (aggregates only from current season)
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
