// AUDIO DIGITAL - логика авторизации

const API_URL = '/api';

// Показать/скрыть пароль, чтобы проверять введённые символы
const togglePassword = document.getElementById('toggle-password');
if (togglePassword) {
  togglePassword.addEventListener('click', () => {
    const input = document.getElementById('login-password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
}

function showMessage(text, type) {
  const el = document.getElementById('auth-message');
  el.textContent = text;
  el.className = `auth-message ${type}`;
  el.style.display = 'block';
}

function switchMode(mode) {
  const forms = {
    login: document.getElementById('login-form'),
    register: document.getElementById('register-form'),
    forgot: document.getElementById('forgot-form'),
    reset: document.getElementById('reset-form')
  };

  Object.values(forms).forEach(f => f.style.display = 'none');
  forms[mode].style.display = 'flex';

  const titles = {
    login: ['Вход в аккаунт', 'Войдите, чтобы управлять своими релизами'],
    register: ['Регистрация артиста', 'Создайте аккаунт — это бесплатно'],
    forgot: ['Восстановление пароля', 'Получите токен для сброса пароля'],
    reset: ['Новый пароль', 'Введите токен и новый пароль']
  };

  document.getElementById('auth-title').textContent = titles[mode][0];
  document.getElementById('auth-subtitle').textContent = titles[mode][1];
  document.getElementById('auth-message').style.display = 'none';
}

// Переключение режимов
document.querySelectorAll('[data-mode]').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    switchMode(e.target.dataset.mode);
  });
});

document.getElementById('forgot-link').addEventListener('click', (e) => {
  e.preventDefault();
  switchMode('forgot');
});

// Проверка URL параметра
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('mode') === 'register') {
  switchMode('register');
}

// Регистрация
document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const name = document.getElementById('register-name').value.trim();
  const email = document.getElementById('register-email').value.trim();
  const password = document.getElementById('register-password').value;
  const confirm = document.getElementById('register-confirm').value;

  if (password !== confirm) {
    showMessage('Пароли не совпадают', 'error');
    return;
  }

  try {
    const response = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      showMessage(data.message || 'Ошибка регистрации', 'error');
      return;
    }

    showMessage(data.message || 'Аккаунт создан.', 'success');

    if (data.token) {
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setTimeout(() => { window.location.href = '/dashboard.html'; }, 900);
    } else {
      document.getElementById('register-form').reset();
    }
  } catch (error) {
    showMessage('Ошибка соединения с сервером', 'error');
  }
});

// Вход
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      showMessage(data.message || 'Ошибка входа', 'error');
      return;
    }

    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));

    showMessage('Вход выполнен! Перенаправляем...', 'success');

    const role = data.user.role;
    setTimeout(() => {
      if (role === 'OWNER' || role === 'ADMINISTRATOR') {
        window.location.href = '/admin.html';
      } else if (role === 'MODERATOR' || role === 'A_AND_R') {
        window.location.href = '/moderator.html';
      } else {
        window.location.href = '/dashboard.html';
      }
    }, 1000);
  } catch (error) {
    showMessage('Ошибка соединения с сервером', 'error');
  }
});

// Восстановление пароля
document.getElementById('forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('forgot-email').value.trim();

  try {
    const response = await fetch(`${API_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const data = await response.json();

    if (!response.ok) {
      showMessage(data.message || 'Ошибка', 'error');
      return;
    }

    if (data.resetToken) {
      document.getElementById('reset-token').value = data.resetToken;
      showMessage('Токен получен. Введите новый пароль.', 'success');
      setTimeout(() => switchMode('reset'), 800);
    } else {
      showMessage('Токен отправлен на email', 'success');
    }
  } catch (error) {
    showMessage('Ошибка соединения с сервером', 'error');
  }
});

// Установка нового пароля
document.getElementById('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const tokenValue = document.getElementById('reset-token').value.trim();
  const password = document.getElementById('reset-password').value;

  try {
    const response = await fetch(`${API_URL}/auth/reset-password/${tokenValue}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });

    const data = await response.json();

    if (!response.ok) {
      showMessage(data.message || 'Ошибка', 'error');
      return;
    }

    showMessage('Пароль успешно изменён. Перенаправляем на вход...', 'success');
    setTimeout(() => switchMode('login'), 1500);
  } catch (error) {
    showMessage('Ошибка соединения с сервером', 'error');
  }
});