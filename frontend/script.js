// AUDIO DIGITAL - интерактивность

document.addEventListener('DOMContentLoaded', () => {
  // Плавная прокрутка для якорей
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      e.preventDefault();
      const target = document.querySelector(this.getAttribute('href'));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // Анимация появления элементов при скролле
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.feature-card, .news-card, .contact-item').forEach(el => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(30px)';
    el.style.transition = 'all 0.6s ease';
    observer.observe(el);
  });

  // Эффект параллакса для hero
  window.addEventListener('scroll', () => {
    const scrolled = window.pageYOffset;
    const hero = document.querySelector('.hero');
    if (hero && scrolled < window.innerHeight) {
      hero.style.backgroundPositionY = `${scrolled * 0.5}px`;
    }
  });

  document.getElementById('footer-year').textContent = new Date().getFullYear();

  console.log('AUDIO DIGITAL сайт загружен');

  // Загрузка новостей с сервера
  loadNews();
});

async function loadNews() {
  const grid = document.getElementById('news-grid');
  if (!grid) return;

  try {
    const response = await fetch('/api/news');
    const data = await response.json();

    if (!response.ok || !data.news || data.news.length === 0) {
      grid.innerHTML = '<div class="empty-state">Новостей пока нет</div>';
      return;
    }

    grid.innerHTML = data.news.map(n => `
      <article class="news-card">
        <h3>${escapeHtml(n.title)}</h3>
        <p>${escapeHtml(n.content.substring(0, 180))}${n.content.length > 180 ? '...' : ''}</p>
        <span class="news-date">${new Date(n.created_at).toLocaleDateString('ru-RU')}</span>
      </article>
    `).join('');
  } catch (error) {
    grid.innerHTML = '<div class="empty-state">Не удалось загрузить новости</div>';
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}