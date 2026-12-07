# Portfolio API

Laravel 13 API for administrator sessions and portfolio reviews. Versioned
routes are served under `/api/v1`; the Vercel-facing same-origin proxy and
portfolio chat function are owned by `apps/userview/api`.

## Database and administrator setup

Configure PostgreSQL in this app's `.env`, then run:

```bash
composer install
php artisan key:generate
php artisan migrate --force
php artisan admin:create daganajulius5@gmail.com
```

Run the admin command directly in an interactive terminal. It prompts for a
new password and stores only its Laravel hash. Use a unique password with at
least 12 characters. Do not put credentials in frontend variables or commit
them.

Set `ADMIN_APP_URL` to the public frontend origin. Set `SESSION_SECURE_COOKIE`
to `true` in production and configure a production mail transport so password
reset emails can be delivered. The default local mail transport logs messages.

## API routes

- `GET /api/v1/reviews` and `POST /api/v1/reviews` are public.
- `POST /api/v1/admin/login`, `POST /api/v1/admin/logout`, and
  `GET /api/v1/admin/session` manage administrator sessions.
- `GET /api/v1/admin/reviews` and `DELETE /api/v1/admin/reviews/{id}` require
  an authenticated administrator session.
- `/api/v1/admin/password/forgot` and `/api/v1/admin/password/reset` support
  password recovery.

The API uses CSRF-protected Laravel sessions. The Vercel proxy forwards the
session cookie and must be configured with `PORTFOLIO_API_ORIGIN`, the HTTPS
origin of this API. API response contracts and OpenAPI specs are in
`contracts/`.
