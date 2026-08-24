#!/usr/bin/env node

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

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

if (!supabaseUrl || !supabaseKey) {
  console.error(
    `[${new Date().toISOString()}] [ERROR] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env`,
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function keepAlive() {
  const start = Date.now();
  console.log(`[${new Date().toISOString()}] [INFO] Pinging Supabase database (${supabaseUrl})...`);

  try {
    const { data, error } = await supabase.from('gameweeks').select('gameweek').limit(1);
    const duration = Date.now() - start;

    if (error) {
      console.error(
        `[${new Date().toISOString()}] [ERROR] Query returned error after ${duration}ms:`,
        error,
      );
      process.exit(1);
    }

    console.log(
      `[${new Date().toISOString()}] [SUCCESS] Database is awake and responsive (${duration}ms). Rows returned: ${data?.length ?? 0}`,
    );
  } catch (err) {
    const duration = Date.now() - start;
    console.error(
      `[${new Date().toISOString()}] [ERROR] Ping failed after ${duration}ms:`,
      err,
    );
    process.exit(1);
  }
}

keepAlive();
