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

const MAX_RETRIES = 3;

async function getPlayerResult(player: UnprocessedPlayer) {
  if (!player?.fantasy_id || !player?.gameweek) {
    throw new Error(`Pick ${player?.pick_id ?? '?'} has no fantasy_id or gameweek`);
  }
  try {
    const data = await fetchPlayerSummary(player.fantasy_id);
    const gwStats = data.history?.find((h) => h.round === player.gameweek);
    if (!gwStats) {
      throw new Error(
        `Player ${player.player} (fantasy_id=${player.fantasy_id}) has no history for gameweek ${player.gameweek}`,
      );
    }
    return gwStats.total_points * (player.is_captain ? 2 : 1);
  } catch (error) {
    console.error(error);
    throw error;
  }
}

async function fetchPlayerSummary(
  fantasyId: number,
): Promise<{ history: { round: number; total_points: number }[] }> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fetchOnce(fantasyId);
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === MAX_RETRIES) throw error;
      await sleep(1000 * attempt);
    }
  }
  throw lastError;
}

async function fetchOnce(fantasyId: number) {
  const res = await fetch(`https://fantasy.premierleague.com/api/element-summary/${fantasyId}/`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3',
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new FplApiError(`FPL API error ${res.status} for fantasy_id=${fantasyId}: ${text.slice(0, 200)}`, res.status);
  }
  if (!text.trim()) {
    throw new FplApiError(`FPL API returned empty body for fantasy_id=${fantasyId}`, res.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new FplApiError(
      `FPL API returned invalid JSON for fantasy_id=${fantasyId}: ${text.slice(0, 200)}`,
      res.status,
    );
  }
}

class FplApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof FplApiError)) return true;
  return error.status !== 404;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
