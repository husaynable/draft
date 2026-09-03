-- 1. Add season column to gameweeks, picks, and results tables
ALTER TABLE "public"."gameweeks"
  ADD COLUMN IF NOT EXISTS "season" text NOT NULL DEFAULT '2025-2026';

ALTER TABLE "public"."picks"
  ADD COLUMN IF NOT EXISTS "season" text NOT NULL DEFAULT '2025-2026';

ALTER TABLE "public"."results"
  ADD COLUMN IF NOT EXISTS "season" text NOT NULL DEFAULT '2025-2026';

-- 2. Update constraints and indexes
ALTER TABLE "public"."gameweeks"
  DROP CONSTRAINT IF EXISTS "gameweeks_gameweek_key",
  DROP CONSTRAINT IF EXISTS "gameweeks_pkey" CASCADE;

ALTER TABLE "public"."gameweeks"
  ADD PRIMARY KEY ("season", "gameweek");

CREATE INDEX IF NOT EXISTS "idx_picks_season_gw" 
  ON "public"."picks" ("season", "gameweek");

CREATE INDEX IF NOT EXISTS "idx_picks_owner" 
  ON "public"."picks" ("owner");

CREATE INDEX IF NOT EXISTS "idx_results_season_gw" 
  ON "public"."results" ("season", "gameweek");

-- 3. Recreate views with season support
DROP VIEW IF EXISTS "public"."player_stats_by_owner_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_by_owner" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats_v2" CASCADE;
DROP VIEW IF EXISTS "public"."player_stats" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_owner" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_with_gw" CASCADE;
DROP VIEW IF EXISTS "public"."all_results_v2" CASCADE;
DROP VIEW IF EXISTS "public"."all_results" CASCADE;
DROP VIEW IF EXISTS "public"."unprocessed_players" CASCADE;

-- Recreate unprocessed_players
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
  WHERE ((gw.last_gameday < CURRENT_DATE) AND (gw.is_processed = false) AND (NOT (p.id IN ( SELECT results.pick_id
           FROM results
          WHERE (results.pick_id IS NOT NULL)))));

-- Recreate all_results
CREATE OR REPLACE VIEW "public"."all_results" AS
 SELECT p.name,
    p.club,
    p.photo_url,
    r.points,
    r.id,
    r.season
   FROM (players p
     JOIN results r ON ((p.name = r.player)))
UNION
 SELECT p.name,
    pi.club,
    p.photo_url,
    r.points,
    pi.id,
    pi.season
   FROM ((players p
     JOIN picks pi ON ((p.name = pi.player)))
     JOIN results r ON ((pi.id = r.pick_id)));

-- Recreate all_results_with_owner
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
     JOIN results r ON ((pi.id = r.pick_id)));

-- Recreate all_results_with_gw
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
     JOIN results r ON ((pi.id = r.pick_id)));

-- Recreate all_results_v2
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

-- Recreate player_stats and player_stats_v2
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

-- Recreate player_stats_by_owner and player_stats_by_owner_v2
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
