import { defineEventHandler, getQuery, createError, EventHandlerRequest } from 'h3';
import { supabase } from '../../../../supabase';

export interface PlayerHistoryModel {
    gameweek: number;
    points: number;
    price: number;
    is_captain: boolean;
    owner: string;
    club: string;
    opponent?: string; // Optional as not all rows might have it or it might be missing in DB view
    // schema from previous context: 'all_results_v2' has basic fields.
    // referencing picks.ts: gameweek, owner, points, name, club, photo_url, position, price, pick_order, is_captain.
}

export default defineEventHandler<EventHandlerRequest, Promise<PlayerHistoryModel[]>>(async (event) => {
    const query = getQuery(event);
    const name = query['name'] as string;

    if (!name) {
        throw createError({
            statusCode: 400,
            statusMessage: 'Player name is required',
        });
    }

    const { data, error } = await supabase
        .from('all_results_v2')
        .select('*')
        .eq('name', name)
        .order('gameweek', { ascending: true });

    if (error) {
        throw createError({
            statusCode: 500,
            statusMessage: error.message,
        });
    }

    return data as PlayerHistoryModel[];
});
