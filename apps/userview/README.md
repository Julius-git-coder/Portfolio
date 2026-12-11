# Julius Dagana Portfolio

This is the public React/Vite portfolio app in a three-app repository. The
separate review admin is in `../admin`; the Laravel API is in `../api`.

## Applications

- This app owns the public portfolio, chatbot UI, `/api/chat` function, and
  same-origin `/api/v1/*` proxy for Laravel-backed reviews and admin sessions.
- `../admin` owns review management, Firebase rules, and admin authentication.
- `../api` owns the Laravel 13 API and its response contracts/OpenAPI spec.

## Local development

Requirements: Node.js 22+, PHP 8.3+, Composer, and npm.

```bash
npm ci
npm --prefix ../admin ci
npm --prefix ../api/agent ci
composer install --working-dir=../api
cp .env.example .env
cp ../admin/.env.example ../admin/.env
cp ../api/agent/.env.example ../api/agent/.env
npm run dev:all
```

The public app is available at `http://127.0.0.1:5173`. Admin is available at
`http://127.0.0.1:5173/admin/` or directly at
`http://127.0.0.1:5174/admin/`. The local Laravel health endpoint is at
`http://127.0.0.1:5173/api/v1/health`. `npm run dev:all` also starts the Laravel
queue worker, Laravel scheduler, and the private Career Agent worker on port
8100. Configure
`GROQ_API_KEY` in this app's `.env` for the public chatbot. For Career Agent
preparation, set `CAREER_AGENT_GROQ_API_KEY` in `../api/agent/.env` and the
same random `CAREER_AGENT_WORKER_TOKEN` in both that file and `../api/.env`.
The Career Agent sends only public job details and manually verified facts and
skills to Groq; CV documents, extracted CV text, and evidence notes remain
local. Common email, phone, street-address, and URL patterns in text fields
are redacted before worker calls.

## Build and verification

```bash
npm run build:deploy
npm run test:all
npm run lint:all
```

The deployment build nests the admin app under `dist/admin`. Deploy `../api`
with PostgreSQL, configure an administrator using `php artisan admin:create`,
and set `PORTFOLIO_API_ORIGIN` in Vercel to the API host's HTTPS origin. The
same-origin proxy forwards Laravel session cookies for `/admin`; configure
`SESSION_SECURE_COOKIE=true` and a production mail transport on the API for
secure login and password recovery.

For Vercel, set the project **Root Directory** to `apps/userview` and enable
including source files outside that directory so the build can access `../admin`.

## Firebase

See [FIREBASE_SETUP.md](../admin/docs/FIREBASE_SETUP.md) for Firestore
rules, Firebase Auth, admin-role provisioning, and deployment configuration.
