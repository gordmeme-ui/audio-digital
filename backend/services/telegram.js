// Отправка релизов в Telegram-канал лейбла

function formatDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function buildReleasePost(release) {
  const lines = [
    'Новый релиз',
    '',
    `Артист: ${release.artist_name || release.artist || '-'}`,
    `Название: ${release.title || '-'}`,
    `Лейбл: ${release.label || 'AUDIO DIGITAL'}`,
    `Жанр: ${release.genre || '-'}`,
    `Дата релиза: ${formatDate(release.release_date)}`,
    `Тип: ${release.type || 'Single'}`
  ];
  if (release.platform_url) lines.push('', `Платформа: ${release.platform_url}`);
  return lines.join('\n');
}

async function sendTelegramText(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn('Telegram не настроен: задайте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID');
    return { ok: false, reason: 'not_configured' };
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: false })
    });
    const data = await response.json();
    if (!data.ok) throw new Error(data.description || 'Ошибка Telegram API');
    return { ok: true, messageId: data.result?.message_id };
  } catch (error) {
    console.error('Ошибка отправки в Telegram:', error.message);
    return { ok: false, error: error.message };
  }
}

async function sendReleasePost(release) {
  return sendTelegramText(buildReleasePost(release));
}

async function sendFreshTunesForward(release) {
  const lines = [
    '📤 FreshTunes: релиз одобрен и готов к отправке',
    '',
    `Артист: ${release.artist_name || release.artist || '-'}`,
    `Название: ${release.title || '-'}`,
    `Жанр: ${release.genre || '-'}`,
    `Тип: ${release.type || 'Single'}`,
    `Дата релиза: ${formatDate(release.release_date)}`,
    `UPC: ${release.upc || 'не указан'}`,
  ];
  if (release.cover_url) lines.push(`Обложка: ${release.cover_url}`);
  if (release.file_url) lines.push(`Аудио: ${release.file_url}`);
  lines.push('', 'Нужно загрузить релиз в FreshTunes вручную (публичного API у FreshTunes нет).');
  return sendTelegramText(lines.join('\n'));
}

module.exports = { buildReleasePost, sendReleasePost, sendFreshTunesForward, sendTelegramText };
