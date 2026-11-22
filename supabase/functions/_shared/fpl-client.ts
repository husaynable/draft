import type { FplFixture, FplLiveResponse } from './live-points-core.ts';

const FPL_BASE_URL = 'https://fantasy.premierleague.com/api';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAX_RETRIES = 3;
const BOOTSTRAP_CACHE_TTL_MS = 6 * 60 * 60_000;

export interface FplBootstrapTeamLookup {
  teamIdByShortName: Map<string, number>;
  teamIdByFantasyId: Map<number, number>;
}

interface RawFplBootstrap {
  teams?: Array<{ id: number; short_name: string }>;
  elements?: Array<{ id: number; team: number }>;
}

let cachedTeamLookup: { data: FplBootstrapTeamLookup; fetchedAt: number } | null = null;

export class FplApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'FplApiError';
  }
}

export async function fetchEventFixtures(gameweek: number): Promise<FplFixture[]> {
  return fetchJsonWithRetry<FplFixture[]>(`${FPL_BASE_URL}/fixtures/?event=${gameweek}`);
}

export async function fetchEventLive(gameweek: number): Promise<FplLiveResponse> {
  return fetchJsonWithRetry<FplLiveResponse>(`${FPL_BASE_URL}/event/${gameweek}/live/`);
}

export async function fetchBootstrapTeamLookup(): Promise<FplBootstrapTeamLookup> {
  if (cachedTeamLookup && Date.now() - cachedTeamLookup.fetchedAt < BOOTSTRAP_CACHE_TTL_MS) {
    return cachedTeamLookup.data;
  }

  const raw = await fetchJsonWithRetry<RawFplBootstrap>(`${FPL_BASE_URL}/bootstrap-static/`);
  const teamIdByShortName = new Map<string, number>();
  for (const team of raw.teams ?? []) {
    if (team.short_name) {
      teamIdByShortName.set(team.short_name.toUpperCase(), team.id);
    }
  }

  const teamIdByFantasyId = new Map<number, number>();
  for (const el of raw.elements ?? []) {
    teamIdByFantasyId.set(el.id, el.team);
  }

  const data: FplBootstrapTeamLookup = { teamIdByShortName, teamIdByFantasyId };
  cachedTeamLookup = { data, fetchedAt: Date.now() };
  return data;
}

async function fetchJsonWithRetry<T>(url: string): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fetchJsonOnce<T>(url);
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === MAX_RETRIES) {
        throw error;
      }
      await sleep(1000 * attempt);
    }
  }
  throw lastError;
}

async function fetchJsonOnce<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': DEFAULT_USER_AGENT,
      Accept: 'application/json',
    },
  });

  const text = await res.text();
  if (!res.ok) {
    throw new FplApiError(`FPL API error ${res.status} for ${url}: ${text.slice(0, 200)}`, res.status);
  }
  if (!text.trim()) {
    throw new FplApiError(`FPL API returned empty body for ${url}`, res.status);
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new FplApiError(`FPL API returned invalid JSON for ${url}: ${text.slice(0, 200)}`, res.status);
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof FplApiError)) return true;
  return error.status !== 404 && error.status !== 400;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
