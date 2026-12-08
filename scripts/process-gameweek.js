#!/usr/bin/env node
// Calls the gameweek_processer Supabase Edge Function to fetch FPL points & actions
// and save them into the `results` table. Secrets are read from .env.
// Fetches FPL live data locally to avoid datacenter IP 403s on Supabase Edge.
// Pass --backfill to populate missing minutes/stats_json for already-processed gameweeks.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '../.env');

// Load environment variables from .env if present
const env = { ...process.env };
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      if (!env[key]) env[key] = val;
    }
  }
}

const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_API_KEY;
const functionSecret = env.FUNCTION_SECRET;

if (!supabaseUrl || !supabaseKey || !functionSecret) {
  console.error(
    `[${new Date().toISOString()}] [ERROR] Missing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY or FUNCTION_SECRET in .env`,
  );
  process.exit(1);
}

const isBackfill = process.argv.includes('--backfill');
const functionUrl = `${supabaseUrl}/functions/v1/gameweek_processer`;
const FPL_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function callProcesser(payload) {
  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${supabaseKey}`,
      'X-Function-Secret': functionSecret,
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  if (!response.ok) {
    console.error(
      `[${new Date().toISOString()}] [ERROR] HTTP ${response.status}: ${text.slice(0, 500)}`,
    );
    process.exit(1);
  }

  return JSON.parse(text);
}

async function fetchLocalFplPerformance(gameweek, fantasyIds) {
  const url = `https://fantasy.premierleague.com/api/event/${gameweek}/live/`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': FPL_USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`FPL API HTTP ${res.status} for ${url}`);
  }
  const data = await res.json();
  const wanted = new Set(fantasyIds);
  const perfByFantasyId = {};
  for (const el of data.elements ?? []) {
    if (wanted.has(el.id) && typeof el.stats?.total_points === 'number') {
      perfByFantasyId[String(el.id)] = {
        total_points: el.stats.total_points,
        minutes: typeof el.stats?.minutes === 'number' ? el.stats.minutes : 0,
        explain: Array.isArray(el.explain) ? el.explain : [],
      };
    }
  }
  return perfByFantasyId;
}

async function processGameweek() {
  const modeLabel = isBackfill ? 'backfill missing result stats' : 'process unprocessed picks';
  console.log(`[${new Date().toISOString()}] [INFO] Checking picks to ${modeLabel} (${functionUrl})...`);

  const listBody = await callProcesser(isBackfill ? { listBackfill: true } : { listOnly: true });
  const pending = listBody.pending ?? [];
  const gameweeks = listBody.gameweeks ?? [];

  if (pending.length === 0) {
    console.log(
      `[${new Date().toISOString()}] [INFO] ${isBackfill ? 'All results already have stats stored.' : 'No unprocessed picks found.'}`,
    );
    return;
  }

  const pointsByGameweek = {};
  for (const gw of gameweeks) {
    const gwFantasyIds = pending
      .filter((p) => p.gameweek === gw && typeof p.fantasy_id === 'number')
      .map((p) => p.fantasy_id);

    try {
      console.log(
        `[${new Date().toISOString()}] [INFO] Fetching FPL live data locally for GW${gw} (${gwFantasyIds.length} picks)...`,
      );
      pointsByGameweek[String(gw)] = await fetchLocalFplPerformance(gw, gwFantasyIds);
    } catch (err) {
      console.warn(
        `[${new Date().toISOString()}] [WARN] Local FPL fetch failed for GW${gw} (${err.message}); falling back to edge function.`,
      );
    }
  }

  const body = await callProcesser(
    isBackfill ? { backfill: true, pointsByGameweek } : { pointsByGameweek },
  );
  const processed = body.pending ?? [];
  const sourcesText = body.sources
    ? ` [sources: ${Object.entries(body.sources)
        .map(([gw, src]) => `GW${gw}=${src}`)
        .join(', ')}]`
    : '';

  console.log(
    `[${new Date().toISOString()}] [SUCCESS] ${isBackfill ? 'Backfilled' : 'Processed'} ${body.count ?? 0} picks (took ${Math.round((Date.now() - start) / 1000)}s)${sourcesText}`,
  );
  if (!isBackfill) {
    for (const p of processed) {
      console.log(
        `  GW${p.gameweek} ${p.season} — ${p.player} (pick_id=${p.pick_id}${p.is_captain ? ', CAPTAIN' : ''})`,
      );
    }
  }
}

const start = Date.now();
processGameweek().catch((err) => {
  console.error(`[${new Date().toISOString()}] [ERROR]`, err);
  process.exit(1);
});
