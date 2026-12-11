import { defineEventHandler, getQuery, setResponseHeader } from 'h3';
import {
  findMatchingEspnEvent,
  parseEspnMatchFormations,
  type EspnScoreboardEvent,
  type EspnTeamRoster,
  type MatchFormationResponse,
} from '../../../../utils/espn-formation';
import { FPL_HEADERS } from '../../../../utils/fpl-fixtures-server';

interface ScoreboardCacheEntry {
  events: EspnScoreboardEvent[];
  expiresAt: number;
}

interface FormationCacheEntry {
  data: MatchFormationResponse;
  expiresAt: number;
}

const SCOREBOARD_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FORMATION_TTL_MS = 60 * 60 * 1000; // 60 minutes

const scoreboardCache = new Map<string, ScoreboardCacheEntry>();
const formationCache = new Map<string, FormationCacheEntry>();

function formatDateCompact(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

async function fetchEspnScoreboardForDate(dateKey: string): Promise<EspnScoreboardEvent[]> {
  const now = Date.now();
  const cached = scoreboardCache.get(dateKey);
  if (cached && cached.expiresAt > now) {
    return cached.events;
  }

  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=${dateKey}`,
      { headers: FPL_HEADERS },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { events?: EspnScoreboardEvent[] };
    const events = Array.isArray(json.events) ? json.events : [];
    scoreboardCache.set(dateKey, { events, expiresAt: now + SCOREBOARD_TTL_MS });
    return events;
  } catch {
    return [];
  }
}

export default defineEventHandler(async (event): Promise<MatchFormationResponse> => {
  const query = getQuery(event);
  const home = String(query['home'] || '').trim();
  const away = String(query['away'] || '').trim();
  const homeName = String(query['homeName'] || '').trim();
  const awayName = String(query['awayName'] || '').trim();
  const kickoff = String(query['kickoff'] || '').trim();

  if (!home || !away || !kickoff) {
    return { home: null, away: null };
  }

  const kickoffDate = new Date(kickoff);
  if (Number.isNaN(kickoffDate.getTime())) {
    return { home: null, away: null };
  }

  const dateKey = formatDateCompact(kickoffDate);
  const cacheKey = `${dateKey}:${home.toUpperCase()}:${away.toUpperCase()}`;
  const now = Date.now();
  const cached = formationCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    setResponseHeader(event, 'Cache-Control', 'public, max-age=1800');
    return cached.data;
  }

  // Try kickoff UTC date first; if not found (late/early kickoff timezone shift), check +/- 1 day
  let matchedEvent = findMatchingEspnEvent(
    await fetchEspnScoreboardForDate(dateKey),
    home,
    away,
    homeName,
    awayName,
  );

  if (!matchedEvent) {
    const prevDay = formatDateCompact(new Date(kickoffDate.getTime() - 24 * 60 * 60 * 1000));
    const nextDay = formatDateCompact(new Date(kickoffDate.getTime() + 24 * 60 * 60 * 1000));
    const [prevEvents, nextEvents] = await Promise.all([
      fetchEspnScoreboardForDate(prevDay),
      fetchEspnScoreboardForDate(nextDay),
    ]);
    matchedEvent =
      findMatchingEspnEvent(prevEvents, home, away, homeName, awayName) ??
      findMatchingEspnEvent(nextEvents, home, away, homeName, awayName);
  }

  if (!matchedEvent?.id) {
    return { home: null, away: null };
  }

  try {
    const summaryRes = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=${matchedEvent.id}`,
      { headers: FPL_HEADERS },
    );
    if (!summaryRes.ok) {
      return { home: null, away: null };
    }
    const summaryJson = (await summaryRes.json()) as { rosters?: EspnTeamRoster[] };
    const rosters = Array.isArray(summaryJson.rosters) ? summaryJson.rosters : [];
    const parsed = parseEspnMatchFormations(rosters);

    formationCache.set(cacheKey, {
      data: parsed,
      expiresAt: now + FORMATION_TTL_MS,
    });
    setResponseHeader(event, 'Cache-Control', 'public, max-age=1800');
    return parsed;
  } catch {
    return { home: null, away: null };
  }
});
