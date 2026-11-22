#!/usr/bin/env node
// Registers the Telegram Bot webhook (pointing to Supabase Edge Function `telegram_webhook`)
// and sets the Russian command menu. Pass `--get-chat-id` to inspect recent updates and find
// your shared group's TELEGRAM_CHAT_ID.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '../.env');

const env = { ...process.env };
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed
        .slice(idx + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (!env[key]) env[key] = val;
    }
  }
}

const args = new Set(process.argv.slice(2));
const botToken = env.TELEGRAM_BOT_TOKEN;
const supabaseUrl = env.VITE_SUPABASE_URL;
const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET;

if (!botToken) {
  console.error('[ERROR] Missing TELEGRAM_BOT_TOKEN in environment or .env');
  process.exit(1);
}

async function callTelegram(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(`Telegram ${method} failed: ${JSON.stringify(data)}`);
  }
  return data.result;
}

async function main() {
  if (args.has('--get-chat-id')) {
    console.log('[INFO] Fetching recent updates (webhook must be unset or inactive to see updates)...');
    const updates = await callTelegram('getUpdates', { limit: 20 });
    if (!updates.length) {
      console.log('[INFO] No recent updates found. Send a message in your Telegram group and re-run.');
      return;
    }
    const seen = new Map();
    for (const u of updates) {
      const chat = u.message?.chat || u.my_chat_member?.chat;
      if (chat) {
        seen.set(chat.id, chat);
      }
    }
    console.log('[INFO] Discovered chats:');
    for (const [id, chat] of seen.entries()) {
      console.log(`  chat_id=${id}  type=${chat.type}  title="${chat.title || chat.username || ''}"`);
    }
    return;
  }

  if (!supabaseUrl || !webhookSecret) {
    console.error('[ERROR] Missing VITE_SUPABASE_URL or TELEGRAM_WEBHOOK_SECRET in environment or .env');
    process.exit(1);
  }

  const webhookUrl = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/telegram_webhook`;
  console.log(`[INFO] Registering Telegram webhook -> ${webhookUrl}`);

  await callTelegram('setWebhook', {
    url: webhookUrl,
    secret_token: webhookSecret,
    allowed_updates: ['message'],
  });
  console.log('[SUCCESS] Webhook registered.');

  await callTelegram('setMyCommands', {
    commands: [
      { command: 'score', description: 'Текущий счёт и лидеры тура' },
      { command: 'lineups', description: 'Полные составы команд с очками' },
      { command: 'gw', description: 'Статус матчей и расписание проверок' },
      { command: 'live', description: 'Обновить live-очки прямо сейчас' },
      { command: 'help', description: 'Список команд бота' },
    ],
  });
  console.log('[SUCCESS] Russian command menu configured.');

  const info = await callTelegram('getWebhookInfo');
  console.log('[INFO] Current webhook info:', JSON.stringify({ url: info.url, pending_update_count: info.pending_update_count }));
}

main().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
