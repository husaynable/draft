import { defineEventHandler, readBody, createError } from 'h3';
import { supabase } from '../../../../supabase';

export interface UnsubscribePayload {
  endpoint: string;
}

export default defineEventHandler(async (event) => {
  const body = await readBody<UnsubscribePayload>(event);
  const endpoint = body?.endpoint?.trim();

  if (!endpoint) {
    throw createError({ statusCode: 400, statusMessage: 'Subscription endpoint is required' });
  }

  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return { success: true };
});
