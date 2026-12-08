# Portfolio API

Laravel 13 API for administrator sessions, portfolio reviews, and career-agent
policy controls. Versioned routes are served under `/api/v1`; the Vercel-facing
same-origin proxy and portfolio chat function are owned by `apps/userview/api`.

## Database and administrator setup

Configure PostgreSQL in this app's `.env`, then run:

```bash
composer install
php artisan key:generate
php artisan migrate --force
php artisan admin:create daganajulius5@gmail.com
```

The API also requires PHP's `ext-dom` and `ext-zip` extensions for safe,
on-demand DOCX text preview; Composer checks these requirements.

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
- `POST /api/v1/admin/mfa/setup`, `/mfa/confirm`, and `/mfa/challenge` set up
  and verify authenticator-app MFA after password sign-in.
- `GET /api/v1/admin/reviews` and `DELETE /api/v1/admin/reviews/{id}` require
  an authenticated administrator session with MFA verified.
- `/api/v1/admin/password/forgot` and `/api/v1/admin/password/reset` support
  password recovery.
- `GET /api/v1/admin/career-agent` reads the active policy, controls, and
  execution readiness.
- `/api/v1/admin/career-agent/cvs` supports private CV upload, listing,
  download, deletion, and on-demand text preview for the authenticated
  MFA-verified administrator.
- `POST /api/v1/admin/portfolio-content/images` uploads portfolio images,
  including project images and skill icons, for an authenticated
  MFA-verified administrator. The public
  `/api/v1/portfolio-content/images/{uuid}` endpoint serves uploaded media.
- `POST /api/v1/admin/career-agent/cvs/{id}/extract` returns an unpersisted,
  bounded text preview; it does not create profile facts or use an external
  parsing service.
- `PUT /api/v1/admin/career-agent/policy` creates a versioned policy.
- `PATCH /api/v1/admin/career-agent/controls` updates pause and emergency-stop
  controls. Career-agent data routes also require MFA verification.

MFA is required before any administrator data route is available. Sign-in and
session responses report `setup_required`, `challenge_required`, or `verified`.
TOTP secrets are encrypted at rest; recovery codes are shown once and stored as
hashes. TOTP counters prevent code replay. Using a recovery code invalidates the
old factor and requires authenticator setup again. Verified MFA sessions expire
after 12 hours.

CV document management accepts PDF and DOCX files up to 4 MB. File contents,
document names, and original filenames are encrypted with Laravel's `APP_KEY`;
downloads require the admin session and are sent as attachments. Upload,
download, deletion, and successful text-extraction events are audited without
recording filenames or extracted text. An MFA-verified admin can request an
on-demand PDF/DOCX text preview. PDF extraction is limited to the first 10 pages
and DOCX extraction is bounded by archive and text-size limits. Scanned PDFs,
encrypted PDFs, and OCR are not supported. Extracted text is returned with
`Cache-Control: no-store`, is not persisted, and is never sent to an external
AI or parsing service. DOCX extraction briefly writes a mode-0600 temporary
file and removes it after parsing. The preview does not create profile facts;
admins must enter skills manually and verify each against its source before
matching can use it. An admin may explicitly add a selected skill from the
preview as unverified; only the skill and CV document ID are saved, never the
extracted text. CVs are never submitted to employers.

Local development uses the non-public Laravel local disk; production storage
is disabled until a private object-storage disk is explicitly configured with
`CAREER_AGENT_CV_STORAGE_DISK`. The production API rejects local-disk CV
operations; non-development environments require an S3-compatible private
disk. CV files and records expire 30 days after upload, are immediately hidden
from listing and download when expired, and are purged daily at 02:00 UTC. Set
`CAREER_AGENT_CV_RETENTION_DAYS` to an integer from 1 through 3650 to choose
the retention period for new uploads; existing expiration dates do not change.
The scheduler must run in each environment (for example, configure a
once-per-minute `php artisan schedule:run` cron entry); without it, expired CVs
remain inaccessible but their encrypted files and records are not physically
removed. Purge audit events remain under the existing audit-log retention
policy. Preserve `APP_KEY` backups and configure old keys through
`APP_PREVIOUS_KEYS` before planned key rotation; losing all keys that encrypted
stored files makes them unrecoverable. Changing storage disks does not migrate
existing CVs; do not move local development records into production without a
separately secured migration.

The API uses CSRF-protected Laravel sessions. The Vercel proxy forwards the
session cookie and must be configured with `PORTFOLIO_API_ORIGIN`, the HTTPS
origin of this API. API response contracts and OpenAPI specs are in
`contracts/`.

Portfolio image uploads accept JPEG, PNG, and WebP files up to 4 MB and
4000 × 4000 pixels. In local development, `PORTFOLIO_CONTENT_IMAGE_STORAGE_DISK`
defaults to the private `portfolio_media_local` disk; images are served through
the API, not a public storage symlink. Non-local environments must explicitly
set this variable to a configured durable disk (for example `s3`) before
uploads are enabled. The Vercel API proxy forwards image responses to the
public portfolio.

## Autonomous career agent (planned)

> **Planning only:** the career-agent functionality below has not been
> implemented as an operational job-application service. The API supports
> policy settings and pause/stop controls, manual Greenhouse public-listing
> discovery, and a non-submitting match dry run. No application adapters or
> background agent are connected.

### Current implementation status: discovery and match dry run

The admin Career Agent page can register Greenhouse board tokens and manually
sync public listings through the documented, unauthenticated Job Board API at
`https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs`. Source health,
sync timestamps, sanitized listing text, and audit events are stored in the
API database. Greenhouse returns a board's listings in one response; it does
not expose page/cursor controls through this endpoint. The connector reports
that limitation as `single_response`; the admin listings view is separately
paginated. Transient connection failures, HTTP 429, and server errors receive
bounded retries. Redirects are disabled, the remote host is fixed, and only a
validated board token is accepted. A Greenhouse `Retry-After` delay longer
than five seconds is surfaced for a later retry instead of being ignored.

Admin-only endpoints:

- `GET /api/v1/admin/career-agent/sources`
- `POST /api/v1/admin/career-agent/sources`
- `PATCH /api/v1/admin/career-agent/sources/{source}`
- `POST /api/v1/admin/career-agent/sources/{source}/sync`
- `GET /api/v1/admin/career-agent/jobs`
- `GET /api/v1/admin/career-agent/profile/skills`
- `POST /api/v1/admin/career-agent/profile/skills`
- `PATCH /api/v1/admin/career-agent/profile/skills/{profileSkill}`
- `DELETE /api/v1/admin/career-agent/profile/skills/{profileSkill}`
- `POST /api/v1/admin/career-agent/jobs/{job}/evaluate`

Add a source with `company_name`, `board_token`, and optional
`permission_notes`. Syncs only discover and store public listing data. The
returned Greenhouse application links are for viewing on the provider's site;
this integration does not submit applications and does not infer submission
permission from public listing access. Automatic discovery scheduling,
employer verification, CV/profile document storage, generated application
materials, and application adapters remain unimplemented. Source and listing
records are retained until their source is explicitly removed from the
database; no source-deletion interface is provided yet.

The admin page also supports a bounded matching dry run. Skills are entered
manually with an evidence reference and do not affect results until explicitly
verified. The evaluator checks case-insensitive, whole-phrase occurrences in
the job title, description, department, and office fields; each verified skill
has equal weight. Its score and matched-field evidence are stored with profile
and policy snapshots. Changes to the listing, verified skills, or match
threshold mark the stored evaluation stale. This is a keyword triage signal,
not an eligibility decision. The matcher uses only manually verified profile
skills; CV text is not converted into facts. Cover letters/answers, application
preparation, and submission remain unavailable.
Evaluation snapshots retain the verified skill terms used for each run even
after a skill is removed from the current profile; retention/deletion controls
for evaluation history are not implemented yet.

### Architecture

- `apps/admin` will provide the secure career-agent dashboard.
- Laravel in `apps/api` remains the control plane and source of truth for
  application policy, candidate data, jobs, applications, and audit history.
  PostgreSQL stores domain state; Laravel Scheduler dispatches work to Laravel
  Queues backed by Redis.
- A separately run TypeScript/LangGraph worker will live under the API app
  boundary (proposed location: `apps/api/agent`). This keeps the repository at
  three top-level apps while isolating AI orchestration from the PHP API.
  LangGraph manages resumable agent runs; it does not own policy decisions or
  application state transitions.
- `apps/userview` remains the public portfolio and does not receive agent or
  provider credentials.
- n8n is optional for bounded notifications or external workflow glue. Laravel
  remains authoritative; n8n must not make application eligibility decisions
  or submit applications outside the policy engine.

Production needs persistent PostgreSQL and Redis, plus running Laravel
Scheduler/queue workers and the LangGraph worker. Vercel can serve the
frontends and proxy API requests, but is not the background-worker host.

### Autonomous application policy

Ordinary applications that pass every configured check are submitted
automatically; there is no per-application approval step. Initial policy
defaults:

- Minimum match score: **80/100**.
- Employer: verified or meets a documented legitimacy-evidence threshold.
- Maximum: **10 external submission attempts per day**.
- Duplicate prevention, automatic CV selection, cover-letter generation, and
  permitted automatic submission: **enabled**.
- Sensitive questions and unsupported methods: **exception queue**.
- WhatsApp and email alerts: enabled only when the corresponding integration
  is configured and authorized.
- Search intervals are configurable and must respect source rate limits.

The policy must be versioned and editable in the admin dashboard. Laravel
rechecks the active policy immediately before submission, including the daily
limit and emergency-stop state. Ambiguous external attempts count against the
limit until reconciled.

The agent may only use verified professional-profile facts and approved CVs.
It must not invent qualifications, work history, achievements, legal
declarations, or work-authorization answers. Sensitive/legal declarations,
missing facts, suspicious employers, uncertain duplicates, unsupported
automation, CAPTCHA/MFA, and access restrictions require an exception and
notification. No application fees, banking credentials, passwords, offer
acceptance, or legally binding signatures are permitted.

### Official sources and connector contract

Discovery is limited to official company career pages, company-published
feeds, and documented, permitted ATS/company integrations (initial candidates:
Greenhouse, Lever, and Ashby). Do not use random aggregators, unauthorized
scraping, or anti-bot circumvention. Public listing access does not imply
permission to submit applications.

Each source connector must record its identity, documentation/terms notes,
authentication requirements, rate limits, API capabilities, health, and last
successful sync. Discovery and application submission capabilities are
verified and represented separately. Connectors must support pagination,
cursors, rate-limit handling, safe retries, and source-health reporting.
Provider permissions and current documentation must be verified before
enabling each integration.

### Application adapter contract

Adapters share a common interface but are provider-specific. Each declares
supported discovery/submission methods, required authorization, fields and
documents, rate limits, retryable and terminal errors, response format, and
what evidence proves acceptance. Submission uses an idempotency key and
duplicate checks. Store sanitized request/response metadata and confirmation
evidence; do not retain credentials or unnecessary sensitive payloads.

Never fall back to browser automation or another undocumented method. If an
adapter cannot establish reliable acceptance, record an unknown/exception
outcome rather than a successful submission, and reconcile before retrying.

### Data and application lifecycle

Proposed PostgreSQL records include versioned career profiles and verified
facts; private CV metadata and document versions; official sources and source
health; employers and verification evidence; job listings and explainable
match scores; versioned policies; applications, submission attempts, agent
runs, and append-only application events; authorized mailbox connections;
communication classifications; notification preferences and deliveries.
Uploaded CV files are encrypted with the API's `APP_KEY` before they reach a
private storage disk; they must never be placed in public portfolio assets.
Development currently uses Laravel's private local disk. Production requires a
configured private object-storage disk with public access blocked. LangGraph
checkpoints are execution state, separate from Laravel's canonical business
records.

Application states must distinguish preparation, attempt, submission, and
confirmation:

```text
discovered → evaluated → prepared → attempting
                                  ├─→ submitted → confirmed
                                  ├─→ submission_unknown → reconcile/exception
                                  └─→ failed
```

Only adapter-defined reliable acceptance evidence can produce `submitted`.
An independent portal or email confirmation may advance it to `confirmed`.
Network timeouts or unclear responses are `submission_unknown`; they must
never be reported as success or blindly retried.

### Communications, security, and privacy

Email monitoring is limited to the explicitly authorized mailbox and
configured labels/folders, using read-only authorization. Classify
confirmations, recruiter replies, shortlists, interviews, assessments,
rejections, and offers with confidence and supporting evidence. Only clear
evidence may trigger a confirmed shortlist/interview package; uncertain
messages go to review. WhatsApp notifications must use an official authorized
provider.

Keep credentials and OAuth tokens server-side and encrypted. Require secure
administrator access (including MFA before sensitive profile/mailbox data is
enabled), least-privilege provider scopes, audit events, data minimization,
retention/deletion rules, and backups. Treat job listings and email contents as
untrusted input; model output cannot override deterministic Laravel policy
checks or invoke arbitrary actions. Never log secrets or unnecessary personal
data.

### Dashboard and delivery roadmap

Dashboard sections: overview with pause/resume and emergency stop; jobs and
match evidence; applications and their distinct states; exception queue;
verified profile/CVs; source permissions and health; editable policy;
communications and interview preparation; and agent/queue/audit operations.

1. Establish provider permissions, hosting, mailbox/notification choices, and
   the verified profile/CV source of truth.
2. Initial dashboard foundation, policy versioning, audit events, pause/resume,
   emergency stop, manual skill verification, mandatory administrator MFA, and
   encrypted local-development CV management with 30-day retention are
   implemented. Production object-storage configuration remains before
   production CV storage.
3. Greenhouse public discovery is implemented as a manual, discovery-only
   connector; additional official connectors and automated scheduling remain.
4. Explainable keyword match evaluation is implemented in dry-run. A local,
   on-demand CV text preview is implemented, but semantic profile-fact
   extraction, verified profile ingestion, automatic document selection, and
   application preparation remain pending further validation. No extracted
   text becomes a profile fact without explicit manual review and verification.
5. Add one permitted application adapter at a time. Test policy gates,
   idempotency, daily limits, response evidence, reconciliation, and emergency
   stop before enabling autonomous submissions. Once enabled, qualifying
   applications do not require individual approval.
6. Add explicitly authorized mailbox monitoring and email/WhatsApp alerts.
7. Harden retries, monitoring, recovery, privacy retention, backups, and
   operational alerts.

Each phase requires focused unit and integration tests, including concurrent
daily-limit enforcement, duplicate prevention, source pagination/rate limits,
unknown-answer exceptions, ambiguous submission responses, and pause/stop
behavior. Live submission remains disabled until its source's documented
permissions and adapter evidence rules are verified.
