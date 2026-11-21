import { defineEventHandler, readBody, createError, getRequestHeader } from 'h3';
import { supabase } from '../../../../supabase';

export interface SubscribePayload {
  owner: 'hus' | 'saidhus';
  subscription: {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  };
}

export default defineEventHandler(async (event) => {
  const body = await readBody<SubscribePayload>(event);
  const owner = body?.owner;
  const endpoint = body?.subscription?.endpoint?.trim();
  const p256dh = body?.subscription?.keys?.p256dh?.trim();
  const auth = body?.subscription?.keys?.auth?.trim();

  if (owner !== 'hus' && owner !== 'saidhus') {
    throw createError({ statusCode: 400, statusMessage: 'Valid owner is required' });
  }

  if (!endpoint || !p256dh || !auth) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Valid push subscription (endpoint, p256dh, auth) is required',
    });
  }

  const userAgent = getRequestHeader(event, 'user-agent') || null;

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      owner,
      endpoint,
      p256dh,
      auth,
      user_agent: userAgent,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  );

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return { success: true };
});
