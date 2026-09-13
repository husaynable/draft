#!/usr/bin/env node
// Calls the gameweek_processer Supabase Edge Function to fetch FPL points
// and save them into the `results` table. Secrets are read from .env.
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

const functionUrl = `${supabaseUrl}/functions/v1/gameweek_processer`;

async function processGameweek() {
  console.log(`[${new Date().toISOString()}] [INFO] Triggering gameweek_processer (${functionUrl})...`);

  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${supabaseKey}`,
      'X-Function-Secret': functionSecret,
    },
    body: '{}',
  });

  const text = await response.text();

  if (!response.ok) {
    console.error(
      `[${new Date().toISOString()}] [ERROR] HTTP ${response.status}: ${text.slice(0, 500)}`,
    );
    process.exit(1);
  }

  const body = JSON.parse(text);
  const pending = body.pending ?? [];
  console.log(
    `[${new Date().toISOString()}] [SUCCESS] Processed ${body.count ?? 0} picks (took ${Math.round((Date.now() - start) / 1000)}s)`,
  );
  for (const p of pending) {
    console.log(
      `  GW${p.gameweek} ${p.season} — ${p.player} (pick_id=${p.pick_id}${p.is_captain ? ', CAPTAIN' : ''})`,
    );
  }
}

const start = Date.now();
processGameweek().catch((err) => {
  console.error(`[${new Date().toISOString()}] [ERROR]`, err);
  process.exit(1);
});