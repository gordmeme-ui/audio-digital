// Публикация релизов в Telegram-канал лейбла

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Текст собирается только из данных релиза: без UPC и фамилий
function buildReleasePost(release) {
  const lines = [
    '🎧 Новый релиз',
    '',
    `Исполнитель: ${release.artist_name || release.artist || '—'}`,
    `Трек: ${release.title || '—'}`,
    `Лейбл: ${release.label || 'AUDIO DIGITAL'}`,
    `Жанр: ${release.genre || '—'}`,
    `Дата выхода: ${formatDate(release.release_date)}`,
    `Тип: ${release.type || 'Single'}`
  ];

  if (release.platform_url) {
    lines.push('', `Слушать: ${release.platform_url}`);
  }

  return lines.join('\n');
}

async function sendReleasePost(release) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn('Telegram не настроен: задайте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID');
    return { ok: false, reason: 'not_configured' };
  }

  const text = buildReleasePost(release);

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: false
        })
      }
    );

    const data = await response.json();

    if (!data.ok) {
      throw new Error(data.description || 'Ошибка Telegram API');
    }

    return { ok: true, messageId: data.result?.message_id };
  } catch (error) {
    console.error('Ошибка отправки в Telegram:', error.message);
    return { ok: false, error: error.message };
  }
}

module.exports = { buildReleasePost, sendReleasePost };
