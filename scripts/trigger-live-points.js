#!/usr/bin/env node
// Manually triggers the `live_points_notifier` Supabase Edge Function.
// Flags:
//   --force       Bypass fixture schedule window check
//   --dry-run     Fetch FPL & compute diffs without writing to DB or sending Telegram
//   --gw=<num>    Override target gameweek number
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '../.env');

const env = { ...process.env };
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed
        .slice(idx + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '');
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

const cliArgs = process.argv.slice(2);
const force = cliArgs.includes('--force');
const dryRun = cliArgs.includes('--dry-run');
const gwArg = cliArgs.find((a) => a.startsWith('--gw='));
const gameweek = gwArg ? Number.parseInt(gwArg.split('=')[1], 10) : undefined;

const functionUrl = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/live_points_notifier`;

async function triggerLivePoints() {
  const start = Date.now();
  console.log(
    `[${new Date().toISOString()}] [INFO] Triggering live_points_notifier (force=${force}, dryRun=${dryRun}${gameweek ? `, gw=${gameweek}` : ''})...`,
  );

  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${supabaseKey}`,
      'X-Function-Secret': functionSecret,
    },
    body: JSON.stringify({ force, dryRun, ...(gameweek ? { gameweek } : {}) }),
  });

  const text = await response.text();
  if (!response.ok) {
    console.error(`[${new Date().toISOString()}] [ERROR] HTTP ${response.status}: ${text.slice(0, 500)}`);
    process.exit(1);
  }

  const body = JSON.parse(text);
  console.log(
    `[${new Date().toISOString()}] [SUCCESS] Completed in ${Date.now() - start}ms:`,
    JSON.stringify(
      {
        skipped: body.skipped,
        reason: body.reason,
        gameweek: body.gameweek,
        changesCount: body.changesCount,
        persistedCount: body.persistedCount,
        sentTelegram: body.sentTelegram,
        totals: body.totals,
        nextCheckAt: body.nextCheckAt,
        isCompleted: body.isCompleted,
      },
      null,
      2,
    ),
  );

  if (body.previewMessage) {
    console.log('\n--- Telegram Preview Message ---\n');
    console.log(body.previewMessage);
    console.log('\n--------------------------------\n');
  }
}

triggerLivePoints().catch((err) => {
  console.error(`[${new Date().toISOString()}] [ERROR]`, err);
  process.exit(1);
});
