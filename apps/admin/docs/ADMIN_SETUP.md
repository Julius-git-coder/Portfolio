# Admin login and review management

Admin login and review storage are handled by the Laravel API, not Firebase.
See `apps/api/README.md` for PostgreSQL, secure admin account creation, session
configuration, and password recovery setup.

Before deploying, set `PORTFOLIO_API_ORIGIN` in Vercel to the Laravel API's
HTTPS origin. The same-origin Vercel proxy forwards the HttpOnly session cookie
between the admin app and the API.
