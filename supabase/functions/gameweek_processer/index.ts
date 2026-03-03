// Setup type definitions for built-in Supabase Runtime APIs
import '@supabase/functions-js/edge-runtime.d.ts';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../_shared/database.types.ts';

type DB = Database;
// type PublicSchema = DB['public'];

type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

type UnprocessedPlayer = Database['public']['Views']['unprocessed_players']['Row'];

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') as string;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env var');
}

console.info('server started');

const admin: SupabaseClient<DB> = createClient<DB>(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

// Helper: basic auth via header X-Function-Secret (optional)
const FUNCTION_SECRET = Deno.env.get('FUNCTION_SECRET');
function isAuthorized(req: Request): boolean {
  if (!FUNCTION_SECRET) return true; // if not set, allow (dev). Set in prod.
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

    const { data: unprocessedPlayers, error } = await admin.from('unprocessed_players').select('*');
    if (error) throw error;

    const playersResults: { pick_id: number; points: number }[] = [];
    for (const player of unprocessedPlayers) {
      const points = await getPlayerResult(player);
      playersResults.push({ pick_id: player.pick_id!, points });
      await sleep(1000);
    }

    const { error: insertError } = await admin.from('results').insert(playersResults);
    if (insertError) throw insertError;

    return json({ pending: unprocessedPlayers, count: unprocessedPlayers?.length });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

function json(body: Json, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', Connection: 'keep-alive' },
    ...init,
  });
}

async function getPlayerResult(player: UnprocessedPlayer) {
  if (!player?.fantasy_id || !player?.gameweek) {
    throw new Error('Player has no fantasy_id or gameweek');
  }
  try {
    const res = await fetch(
      `https://fantasy.premierleague.com/api/element-summary/${player.fantasy_id}/`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3',
        },
      },
    );
    const data: { history: { round: number; total_points: number }[] } = await res.json();
    const gwStats = data.history.find((h) => h.round === player.gameweek);
    if (!gwStats) {
      throw new Error('Player has no history for this gameweek');
    }
    return gwStats.total_points * (player.is_captain ? 2 : 1);
  } catch (error) {
    console.error(error);
    throw error;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
