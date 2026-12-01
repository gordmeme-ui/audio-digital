// Общие словари AUDIO DIGITAL

const STATUS_LABELS = {
  Draft: 'Черновик',
  Pending: 'На модерации',
  'In Review': 'В обработке',
  Approved: 'Одобрен',
  Rejected: 'Отклонён',
  Delivered: 'Опубликован'
};

const ROLE_LABELS = {
  OWNER: 'Владелец',
  ADMINISTRATOR: 'Админ',
  MODERATOR: 'Модератор',
  ARTIST: 'Артист'
};

function statusLabel(status) {
  return STATUS_LABELS[status] || status || '—';
}

function roleLabel(role) {
  return ROLE_LABELS[role] || role || '—';
}

function statusCssClass(status) {
  return 'status-' + String(status || '').replace(/\s+/g, '\\ ');
}
