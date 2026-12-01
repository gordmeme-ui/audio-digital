# AUDIO DIGITAL

Полноценная платформа дистрибуции музыки: публичный сайт, регистрация артистов, личный кабинет, загрузка релизов, система модерации и защищённая админ-панель.

## Стек

- **Backend:** Node.js, Express, PostgreSQL (`pg`), JWT, bcryptjs, multer
- **Frontend:** HTML, CSS, JavaScript (без сборки, раздаётся статически)
- **Хостинг:** готово к развёртыванию на Render.com (`render.yaml`)

## Структура

```
backend/
  index.js              - сервер и подключение к БД
  config/database.js    - конфигурация пула соединений
  routes/
    authRoutes.js       - регистрация, вход, восстановление пароля
    artistRoutes.js     - кабинет артиста, профиль, релизы, уведомления
    releaseRoutes.js    - просмотр релизов
    moderationRoutes.js - модерация (Pending → In Review → Approved/Rejected → Delivered)
    adminRoutes.js      - статистика, пользователи, роли, новости, журнал, настройки
    newsRoutes.js       - публичные новости
  middleware/
    auth.js             - JWT-аутентификация и проверка ролей
    upload.js           - безопасная загрузка файлов
  models/               - модели User и Release
  uploads/              - загруженные обложки, аудио и аватары
database/
  schema.sql            - полная схема БД + начальные данные
frontend/
  index.html            - главная страница
  auth.html             - вход, регистрация, восстановление пароля
  dashboard.html        - личный кабинет артиста
  moderator.html        - панель модератора
  admin.html            - админ-панель
```

## Роли и безопасность

| Роль | Права |
|------|-------|
| `ARTIST` | свой кабинет, свои релизы, профиль, уведомления |
| `MODERATOR` | очередь проверки, одобрение/отклонение с комментарием, доставка |
| `ADMINISTRATOR` | полный доступ: пользователи, роли, релизы, новости, журнал, настройки |

- Права проверяются **на сервере** middleware `authorize(...)` на каждом приватном эндпоинте.
- При регистрации всегда создаётся только роль `ARTIST`. Повышение роли доступно только через админ-панель.
- Новый аккаунт создаётся с `is_approved = FALSE`: email попадает в базу, но вход открывается только после одобрения администратором в разделе «Пользователи» админ-панели.
- Пароли хранятся в виде bcrypt-хэшей (salt rounds = 12).
- Загрузка файлов ограничена по типу MIME, расширению и размеру; имена файлов генерируются случайно.

## Автопубликация в Telegram

Когда модератор переводит релиз в статус **Delivered**, сервер автоматически отправляет в Telegram-канал лейбла пост, собранный из данных релиза (исполнитель, трек, лейбл, жанр, дата, тип). UPC и фамилии в текст не попадают.

Настройка (переменные окружения):

- `TELEGRAM_BOT_TOKEN` — токен бота от [@BotFather](https://t.me/BotFather);
- `TELEGRAM_CHAT_ID` — ID канала (`@AUDIODIGITALABEL` или числовой ID; бот должен быть администратором канала).

Без этих переменных пост не отправляется, но остальная работа платформы не нарушается. В админ-панели есть кнопка **«📢 Telegram»** для ручной публикации и кнопка **«Ссылка»**, чтобы добавить ссылку на площадку — она попадёт в пост.

## Статусы релизов

`Draft` → `Pending` → `In Review` → `Approved` → `Delivered`
или `Rejected` (с обязательным комментарием модератора).

Модерация занимает до 7 дней. Артист получает уведомление о каждом изменении статуса.

## Локальный запуск

1. Установите PostgreSQL и создайте базу `audio_digital`.
2. Скопируйте `.env.example` в `.env` и укажите `DATABASE_URL` и `JWT_SECRET`.
3. Примените схему:
   ```
   psql "%DATABASE_URL%" -f database/schema.sql
   ```
4. Установите зависимости и запустите:
   ```
   npm install
   npm start
   ```
5. Откройте `http://localhost:5000`.

### Созданные учётные записи (из schema.sql)

| Роль | Email | Пароль |
|------|-------|--------|
| ADMINISTRATOR | AUDIODIGITALAD@GMAIL.COM | AD2241690 |
| MODERATOR | moderator@audiodigital.ru | moderator12345 |

> Внимание: эти хэши паролей сгенерированы для демонстрации. Перед выкаткой в продакшен пересоздайте их через админ-панель и удалите тестовые записи.

## Развёртывание на Render.com

1. Создайте Web Service из этого репозитория — Render прочитает `render.yaml`.
2. Создаётся управляемая PostgreSQL база `audio-digital-db`; `DATABASE_URL` подставится автоматически.
3. Вручную задайте переменные `JWT_SECRET` (или `generateValue` уже в `render.yaml`), `JWT_EXPIRE`, `BCRYPT_SALT_ROUNDS`.
4. После первого деплоя подключитесь к базе и выполните `database/schema.sql` через Render Shell или любой PostgreSQL-клиент.
5. Готово — сайт и API доступны по адресу сервиса.

## API (основное)

| Метод | Путь | Описание |
|-------|------|----------|
| POST | `/api/auth/register` | регистрация артиста |
| POST | `/api/auth/login` | вход |
| POST | `/api/auth/forgot-password` | запрос сброса пароля |
| POST | `/api/auth/reset-password/:token` | новый пароль |
| GET | `/api/artists/profile` | профиль |
| PUT | `/api/artists/profile` | обновление профиля |
| GET/POST | `/api/artists/releases` | список / создание релиза |
| POST | `/api/artists/releases/:id/submit` | отправить на модерацию |
| GET | `/api/artists/notifications` | уведомления |
| GET | `/api/moderation/pending` | очередь проверки |
| POST | `/api/moderation/review/:id` | одобрить / отклонить |
| POST | `/api/moderation/deliver/:id` | доставить |
| GET | `/api/admin/dashboard` | статистика |
| GET/PATCH/DELETE | `/api/admin/users` | управление пользователями |
| POST | `/api/admin/staff` | создать модератора/администратора |
| GET/POST/PUT/DELETE | `/api/admin/news` | новости |
| GET | `/api/admin/logs` | журнал действий |
| GET/PUT | `/api/admin/settings` | настройки платформы |

## Важное примечание о восстановлении пароля

В текущей реализации токен сброса возвращается в ответе API (для работы без SMTP). В продакшене подключите SMTP (например, Nodemailer + SendGrid) и отправляйте ссылку на email, не передавая токен в JSON.
