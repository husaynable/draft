import { sendNotification, setVapidDetails } from 'web-push';
import { supabase } from '../supabase';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  isConfigured: boolean;
}

export interface PickNotificationPayload {
  pickId: number;
  owner: 'hus' | 'saidhus';
  player: string;
  club: string;
  position: string;
  price: number;
  isDraftComplete: boolean;
}

export function getVapidConfig(): VapidConfig {
  const publicKey = (
    process.env['VAPID_PUBLIC_KEY'] ||
    import.meta.env['VITE_VAPID_PUBLIC_KEY'] ||
    ''
  ).trim();
  const privateKey = (process.env['VAPID_PRIVATE_KEY'] || '').trim();
  const subject = (process.env['VAPID_SUBJECT'] || 'mailto:admin@epl-fantasy-draft.local').trim();

  return {
    publicKey,
    privateKey,
    subject,
    isConfigured: Boolean(publicKey && privateKey),
  };
}

export function buildPickNotificationContent(params: PickNotificationPayload) {
  const pickerName = params.owner === 'hus' ? 'Хусайн' : 'Сайд-Хусайн';
  const title = params.isDraftComplete
    ? `${pickerName} завершил драфт!`
    : `${pickerName} сделал пик — ваша очередь!`;
  const body = `${params.player} (${params.club}, ${params.position}) — £${params.price}m`;

  return {
    title,
    body,
    tag: `draft-pick-${params.pickId}`,
    url: '/draft',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
  };
}

export async function sendPickPushNotifications(params: PickNotificationPayload): Promise<void> {
  const config = getVapidConfig();
  if (!config.isConfigured) {
    return;
  }

  const recipient: 'hus' | 'saidhus' = params.owner === 'hus' ? 'saidhus' : 'hus';

  const { data: subscriptions, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('owner', recipient);

  if (error) {
    console.error('Failed to load push subscriptions:', error.message);
    return;
  }

  if (!subscriptions || subscriptions.length === 0) {
    return;
  }

  setVapidDetails(config.subject, config.publicKey, config.privateKey);
  const payload = JSON.stringify(buildPickNotificationContent(params));

  const staleEndpoints: string[] = [];

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload,
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.error('Failed to send web push notification:', err);
        }
      }
    }),
  );

  if (staleEndpoints.length > 0) {
    const { error: cleanupError } = await supabase
      .from('push_subscriptions')
      .delete()
      .in('endpoint', staleEndpoints);

    if (cleanupError) {
      console.error('Failed to clean up stale push subscriptions:', cleanupError.message);
    }
  }
}
