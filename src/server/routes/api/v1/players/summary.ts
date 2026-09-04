import { defineEventHandler, getQuery, createError } from 'h3';

export interface FplHistoryItem {
  element: number;
  fixture: number;
  opponent_team: number;
  total_points: number;
  was_home: boolean;
  kickoff_time: string;
  team_h_score: number | null;
  team_a_score: number | null;
  round: number;
  minutes: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  goals_conceded: number;
  own_goals: number;
  penalties_saved: number;
  penalties_missed: number;
  yellow_cards: number;
  red_cards: number;
  saves: number;
  bonus: number;
  bps: number;
  influence: string;
  creativity: string;
  threat: string;
  ict_index: string;
  starts: number;
  expected_goals: string;
  expected_assists: string;
  expected_goal_involvements: string;
  expected_goals_conceded: string;
  value: number;
  selected: number;
}

export interface FplHistoryPastItem {
  season_name: string;
  total_points: number;
  minutes: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  bonus: number;
  start_cost: number;
  end_cost: number;
}

export interface FplFixtureItem {
  id: number;
  code: number;
  team_h: number;
  team_h_score: number | null;
  team_a: number;
  team_a_score: number | null;
  event: number;
  event_name: string;
  is_home: boolean;
  difficulty: number;
  kickoff_time: string;
}

export interface FplElementSummaryResponse {
  fixtures: FplFixtureItem[];
  history: FplHistoryItem[];
  history_past: FplHistoryPastItem[];
}

export default defineEventHandler(async (event): Promise<FplElementSummaryResponse> => {
  const query = getQuery(event);
  const fantasyId = query['fantasy_id'];

  if (!fantasyId) {
    throw createError({ statusCode: 400, statusMessage: 'fantasy_id parameter is required' });
  }

  try {
    const res = await fetch(`https://fantasy.premierleague.com/api/element-summary/${fantasyId}/`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });

    if (!res.ok) {
      throw createError({
        statusCode: res.status,
        statusMessage: `FPL API error: ${res.statusText}`,
      });
    }

    const data = (await res.json()) as FplElementSummaryResponse;
    return data;
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err?.statusCode) throw error;
    throw createError({
      statusCode: 500,
      statusMessage: err?.message || 'Failed to fetch FPL element summary',
    });
  }
});
