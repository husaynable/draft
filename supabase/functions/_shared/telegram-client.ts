const TELEGRAM_API_BASE = 'https://api.telegram.org';
const MAX_MESSAGE_LENGTH = 4000;

export interface SendMessageOptions {
  disableNotification?: boolean;
  replyToMessageId?: number;
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  htmlText: string,
  options: SendMessageOptions = {},
): Promise<void> {
  const chunks = splitMessageChunks(htmlText, MAX_MESSAGE_LENGTH);

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: chunk,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        disable_notification: options.disableNotification ?? false,
        ...(i === 0 && options.replyToMessageId
          ? { reply_to_message_id: options.replyToMessageId }
          : {}),
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new Error(`Telegram sendMessage failed (${res.status}): ${errorText.slice(0, 300)}`);
    }
  }
}

export function splitMessageChunks(text: string, maxLength = MAX_MESSAGE_LENGTH): string[] {
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks: string[] = [];
  const lines = text.split('\n');
  let current = '';

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= maxLength) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current);
      current = '';
    }

    if (line.length <= maxLength) {
      current = line;
    } else {
      for (let offset = 0; offset < line.length; offset += maxLength) {
        chunks.push(line.slice(offset, offset + maxLength));
      }
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}
