# MVP: Medusa + Go (гибрид) + Vite

Минимальный стенд: **Medusa v2** (каталог и корзина с фронта), **Go** (прокси логина и заказа), **Vite + React** (витрина).

## Требования

- Node.js 20+
- Go 1.22+
- Docker (для PostgreSQL из `docker-compose.yml`) или свой Postgres

## 1. База и Medusa (`backend/`)

```bash
docker compose up -d
```

Скопируйте `backend/.env.template` в `backend/.env` и при необходимости поправьте `DATABASE_URL` и `REDIS_URL` (Redis должен быть доступен, если так задано в шаблоне).

```bash
cd backend
npm install
npx medusa db:migrate
npm run seed
npm run dev
```

Админка: `http://localhost:9000/app`. После seed возьмите **Publishable API key**: Settings → Publishable API Keys → ключ для витрины.

CORS для `http://localhost:5173` включён по умолчанию в [`backend/medusa-config.ts`](backend/medusa-config.ts) (можно переопределить `STORE_CORS` / `AUTH_CORS` / `ADMIN_CORS` в `.env`).

## 2. Gateway (`gateway/`)

```bash
cd gateway
cp .env.example .env
# В .env: MEDUSA_PUBLISHABLE_KEY = тот же publishable key
go run .
```

Сервер слушает `:8080`: `POST /api/auth/login`, `GET /api/orders/:id` (заголовок `Authorization: Bearer <jwt от Medusa>`).

## 3. Витрина (`storefront/`)

```bash
cd storefront
cp .env.example .env
# VITE_MEDUSA_PUBLISHABLE_KEY = publishable key
npm install
npm run dev
```

Откройте `http://localhost:5173`.

## Smoke-чеклист

1. Витрина показывает товары из seed.
2. «В корзину» создаёт/обновляет корзину, видны позиции и итог.
3. «Регистрация + вход» или «Войти» после создания пользователя в админке — JWT сохраняется.
4. В поле заказа ввести `order_...` своего заказа (например созданного в админке) и нажать «Загрузить» — JSON заказа при валидном JWT.

## Структура

| Путь          | Назначение                          |
|---------------|-------------------------------------|
| `backend/`    | Medusa 2.13, API `:9000`            |
| `gateway/`    | Go BFF для auth + order             |
| `storefront/` | Vite storefront, `@medusajs/js-sdk` |
