import { createClient } from 'npm:@supabase/supabase-js@^2.45.4';
import type { Database } from '../_shared/database.types.ts';
import { runLivePointsSync, type LiveSyncOptions } from '../_shared/live-sync-runner.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') as string;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;
const FUNCTION_SECRET = Deno.env.get('FUNCTION_SECRET');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env var');
}

const admin = createClient<Database>(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

function isAuthorized(req: Request): boolean {
  if (!FUNCTION_SECRET) return true; // Dev fallback; set FUNCTION_SECRET in prod
  return req.headers.get('X-Function-Secret') === FUNCTION_SECRET;
}

Deno.serve(async (req: Request) => {
  try {
    if (!isAuthorized(req)) {
      return new Response('Unauthorized', { status: 401 });
    }

    const method = req.method.toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    let options: LiveSyncOptions = {};
    if (method === 'POST') {
      const text = await req.text();
      if (text.trim()) {
        const body = JSON.parse(text) as Record<string, unknown>;
        options = {
          force: body['force'] === true,
          dryRun: body['dryRun'] === true,
          gameweek: typeof body['gameweek'] === 'number' ? body['gameweek'] : undefined,
          sendTelegram: body['sendTelegram'] !== false,
        };
      }
    }

    const result = await runLivePointsSync(admin, options);
    return new Response(JSON.stringify(result), {
      headers: { 'Content-Type': 'application/json', Connection: 'keep-alive' },
    });
  } catch (err) {
    console.error('live_points_notifier error:', err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
