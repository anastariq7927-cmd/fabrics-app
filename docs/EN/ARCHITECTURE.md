# FabriCS 2.0 — Architecture and maintenance guide

> Other languages: [Português](../PT/ARQUITETURA.md) · [Français](../FR/ARCHITECTURE.md)

Reference document for whoever will **maintain, fix or extend** the code. It explains how the pieces fit together, why they were built this way and where to make each kind of change.

| Document | Purpose |
|---|---|
| [README.md](../../README.md) | Quick overview and how to run (Portuguese) |
| **this document** | Architecture, flows, decisions and maintenance recipes |
| [DEPLOIEMENT.md](../../DEPLOIEMENT.md), [SERVEUR.md](../../SERVEUR.md) | Going live and preparing the server (French) |
| [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md) | Secure operations: admins, MFA, backups, secret rotation (French) |
| [AUDIT-RGPD-SECURITE.fr.md](../AUDIT-RGPD-SECURITE.fr.md) | GDPR and security audit, action plan (French) |
| [rgpd/](../rgpd/) | Record of processing, processors, procedures (French) |
| [latex/fabrics-documentation.pdf](latex/fabrics-documentation.pdf) | Consolidated PDF version (LaTeX) |

---

## 1. Overview

FabriCS is the making association (3D printing, laser cutting, CAD, electronics) of CentraleSupélec students in Metz, France. The website has three purposes:

1. **Showcase** (fr/en/pt): services, news, the CShell project, partners.
2. **Contact / membership** (`/rejoindre`): a form that stores the message and notifies the team by e-mail.
3. **Fabrication requests** (`/fabrication`): the client uploads a file, sees an estimate and follows the request through a secret link; the team triages it, writes the quote and changes the status in a back office (`/admin`).

### Technology stack

| Layer | Technology |
|---|---|
| Front end | Vite 6, React 19 (JSX, no TypeScript), React Router 7, i18next, three.js, Font Awesome, ALTCHA (captcha) |
| Back end | Node 22, Express 4, HTTP microservices, zod 4 (validation), http-proxy-middleware, helmet, express-rate-limit, multer, nodemailer |
| Data | PostgreSQL through Supabase (Auth, PostgREST, Storage), RLS on every table |
| Production | Docker Compose, Caddy 2.8 (automatic HTTPS, security headers), self-hosted Supabase on the same server, restic (backups) |
| Monorepo | npm workspaces: `frontend`, `packages/*`, `services/*` |

### Principles behind the code

- **The browser only talks to the gateway** (`/api`). The only exceptions are the admin login (Supabase Auth) and file downloads through signed links.
- **The database is the last line of defence.** Even if a service has a bug, RLS (`private.is_admin()`) decides who reads what. Admin routes run their queries *as the user* (`supabaseAsUser`), not with the service key.
- **Only one service speaks SMTP** (`email`). The others call it over HTTP with `INTERNAL_TOKEN`.
- **The schema only changes through migrations** (`supabase/migrations/`), never ad-hoc SQL.
- **Business rules are authoritative on the server** (price, price tier, accepted formats). The front end only mirrors them for the preview.
- **Personal data has an expiry date**: a daily job deletes or anonymises what has expired (GDPR).

---

## 2. Repository map

```
fabrics-app/
├─ frontend/                 React site (Vite)
│  └─ src/
│     ├─ api/client.js       Every HTTP call to the gateway
│     ├─ lib/supabase.js     Supabase client (admin login only)
│     ├─ i18n/               fr.json, en.json, pt.json + language detection
│     ├─ pages/              Public pages (Home, Services, News, CShell, Join, Fabrication, FabricationTrack, Legal…)
│     ├─ admin/              Back office (login + MFA, news, messages, fabrication queue, inspection, GDPR)
│     ├─ fabrication/        3D viewer, mesh analysis, pricing (mirror), form parts
│     ├─ components/         Layout, Nav, Footer, Captcha, Blocks, Reveal, CarScene, Icon
│     ├─ legal/content.js    Legal notice and privacy policy (3 languages)
│     └─ styles/             tokens.css (colours/theme), global.css, fabrication.css
├─ packages/shared/          Code shared by the services (@fabrics/shared)
├─ services/
│  ├─ gateway/   :4000       Entry point: proxy, auth, MFA, captcha, rate limiting, health
│  ├─ content/   :4001       Public content + admin (news, messages, GDPR)
│  ├─ contact/   :4002       Contact form
│  ├─ email/     :4003       SMTP sending (internal)
│  ├─ fabrication/ :4004     Fabrication requests, Storage, quotes, retention
│  └─ Dockerfile             Single image, parameterised by ARG SERVICE
├─ supabase/migrations/      Schema, RLS, seed data, changes (ordered by timestamp)
├─ deploy/
│  ├─ Caddyfile              Public proxy, HTTPS, CSP and headers
│  ├─ supabase/              Override for the self-hosted Supabase docker-compose
│  ├─ backup/                restic backup script
│  └─ deploy.env.example     Server address, SSH user, domain
├─ scripts/                  deploy.sh (everything server-side), start.sh, test.sh
├─ docker-compose.yml        The 5 services
├─ docker-compose.prod.yml   + Caddy (web), Supabase network, gateway not exposed
├─ run.sh, fabrics, fabrics.cmd   Shortcuts to run/test/deploy (Linux/macOS/Windows)
└─ docs/                     This documentation (PT, FR, EN), audit, GDPR
```

---

## 3. Runtime architecture

### 3.1 Development

```
Browser ──▶ Vite :5173 (front end, hot reload)
    │
    └──HTTP /api──▶ gateway :4000 ──▶ content :4001 ──┐
                         │          ├─▶ contact :4002 ─┼──▶ Supabase (dev cloud or local stack)
                         │          └─▶ fabrication :4004
                         │                   │  └──HTTP + INTERNAL_TOKEN──▶ email :4003 ──▶ SMTP
                         └─ /api/captcha, /api/auth/me, /api/health
```

- `npm run dev` (or `./run.sh`, `fabrics start`) starts the 5 services and Vite with `concurrently`.
- They all read **a single `.env` at the root** (`packages/shared` loads `../../../.env`; Vite uses `envDir: '..'`).
- Outside Docker the services only listen on `127.0.0.1` (nobody on the school network can reach them). `./run.sh --host` exposes only Vite and the gateway.

### 3.2 Production

```
Internet ──443──▶ Caddy (web) ──┬─ /api/*                      ──▶ gateway:4000 ──▶ internal services
                                ├─ /auth/v1/*                  ──▶ supabase-api:8000 (Kong)
                                ├─ /storage/v1/object/sign/*   ──▶ supabase-api:8000 (forced download)
                                └─ everything else             ──▶ /srv (front-end build, SPA)

Docker network "default"     : web, gateway, content, contact, fabrication, email
External network fabrics_net : web, gateway, content, contact, fabrication + Supabase stack (supabase-api, supabase-db…)
Supabase PostgreSQL and Kong only listen on the server's 127.0.0.1.
```

- Only Caddy publishes ports (80/443). The gateway is not exposed (`ports: !reset []`).
- `email` is not on the Supabase network: it only needs SMTP.
- `SUPABASE_URL` points to the internal address (`http://supabase-api:8000`); `SUPABASE_PUBLIC_URL` is the public one. `toPublicSupabaseUrl()` rewrites the signed links handed to the browser.

---

## 4. Shared package (`packages/shared`)

Everything more than one service uses. A change here affects every service.

| Export | Role |
|---|---|
| `createService(name)` | Creates the Express app with `/health`, 1 MB JSON, uniform error handling (`{error, details}`) and `listen(port)` on the right host (`LISTEN_HOST` or 127.0.0.1/0.0.0.0) |
| `supabaseService()` | Client with the `service_role` key (bypasses RLS). **Only** for writes triggered by anonymous visitors and for jobs |
| `supabasePublic()` | Client with the public key (subject to RLS) |
| `supabaseAsUser(token)` | Client acting as the signed-in admin: RLS decides |
| `validate(schema, source)` | zod middleware. The validated body replaces `req.body`; the query goes to `req.validated` |
| `HttpError`, `asyncHandler` | Errors with a status; catches rejected promises |
| `PERSON_NAME` | Person-name regex (letters from any alphabet, no digits, URLs or HTML) |
| `safeEqual`, `internalToken()` | Constant-time secret comparison; refuses an `INTERNAL_TOKEN` shorter than 32 characters in production |
| `escapeLike` | Escapes `%`, `_`, `\` in `ilike` filters |
| `logAccess(db, email, action, subject)` | Writes to `admin_access_log` as the admin (RLS) |
| `FAB_BUCKET`, `LOCALES`, `t()`, `resolveLocale()` | Constants and language helpers (`{fr,en,pt}` in jsonb) |
| `toPublicSupabaseUrl`, `bearerToken`, `requireEnv` | Utilities |

Tests: `packages/shared/test/security.test.js`.

---

## 5. Services

### 5.1 gateway (`services/gateway`, :4000)

The only service the browser can reach.

| Public route | Target | Protections |
|---|---|---|
| `GET /api/captcha`, `GET /api/captcha/challenge` | local (`captcha.js`) | 60 req/15 min |
| `/api/content/*` | content | — |
| `POST /api/contact` | contact `/messages` | 5 req/15 min per IP + captcha |
| `POST /api/fabrication/requests` | fabrication | 10 req/h per IP + captcha |
| `/api/fabrication/*` | fabrication | — |
| `GET /api/auth/me` | local | valid JWT |
| `/api/admin/fabrication/*` | fabrication `/admin/*` | admin + MFA (aal2) |
| `/api/admin/*` | content `/admin/*` | admin + MFA (aal2) |
| `GET /api/health` | aggregates every `/health` | — |

- **`auth.js`**: validates the JWT with Supabase (`auth.getUser`), looks up `public.admins`, reads the token's `aal` claim. `requireAdmin` answers 403 without MFA. The admin's e-mail is forwarded in `x-admin-email` (a header coming from the client is always stripped) for the audit log.
- **`captcha.js`**: ALTCHA v2 (PBKDF2 proof of work, no cookie, no third party). Key `ALTCHA_HMAC_KEY` (no key = captcha disabled, acceptable in development only). The payload arrives in the `x-altcha` header; signatures already used are kept in an in-memory `Map` (replay protection; reset on restart, which is acceptable because challenges expire after 10 min).
- **Proxy**: `express.json()` consumes the body; `fixRequestBody` rewrites it **only** if the body parser read it (`req._body`). Multipart uploads are streamed — do not touch this without testing an upload (see the comment in the code).
- **Rate limits in production only** (`NODE_ENV=production`), so they do not lock out development or `scripts/test.sh`.

### 5.2 content (`services/content`, :4001)

| Route | Description |
|---|---|
| `GET /intentions`, `/news`, `/news/:slug`, `/projects/:slug`, `/partners` | Public content, already translated for `locale` |
| `GET/POST /admin/news`, `PATCH/DELETE /admin/news/:id` | News CRUD |
| `GET /admin/messages`, `PATCH/DELETE /admin/messages/:id` | Message inbox (status `new/read/archived`, logged deletion) |
| `GET /admin/data-subject?email=` | GDPR export (messages + requests + events, without `tracking_token` or `staff_notes`) |
| `DELETE /admin/data-subject?email=` | GDPR erasure (Storage files, requests, messages) |

### 5.3 contact (`services/contact`, :4002)

`POST /messages`: validates (zod + `PERSON_NAME` + `website` honeypot), applies the global cap `CONTACT_DAILY_LIMIT` (200/24 h), stores into `contact_messages` with the service key and asks the `email` service to notify the team (with the visitor as `replyTo`). An e-mail failure does **not** fail the request: the message is already saved.

### 5.4 email (`services/email`, :4003)

`POST /send` `{to?, subject, text, html?, replyTo?}`. Requires `x-internal-token` equal to `INTERNAL_TOKEN` (constant-time comparison, fails closed). Without `SMTP_HOST` it only logs to the console — handy in development. Default recipient: `MAIL_TO` (or `SMTP_USER`).

### 5.5 fabrication (`services/fabrication`, :4004)

| File | Role |
|---|---|
| `public.js` | `GET /catalog`, `POST /requests` (multipart), `GET /track/:token` |
| `admin.js` | Queue, detail (+ signed link), quote, status, notes, deletion |
| `pricing.js` | **Source of truth for prices** (`estimate`, `quoteTotals`, `tierFor`) — tested |
| `catalog.js` | Reads services, materials and settings (`fab_services`, `fab_materials`, `fab_settings`) |
| `notify.js` | E-mails to the client (fr/en/pt) and to the team, through the `email` service |
| `retention.js` | Daily GDPR purge (files + `purge_expired_personal_data()`) |

---

## 6. Database

### 6.1 Migrations

| File | Content |
|---|---|
| `20261022000001_schema.sql` | `intentions`, `news` (+ enum `news_source`), `projects`, `partners`, `contact_messages` (+ enum `message_status`), `admins`, trigger `touch_updated_at` |
| `20261022000002_rls.sql` | `private.is_admin()`, RLS and public-read / admin-write policies |
| `20261022000003_seed.sql` | Current site texts in the 3 languages |
| `20261022000004_fabrication.sql` | `fab_services`, `fab_materials`, `fab_settings`, `fab_requests`, `fab_request_events`, enums `fab_tier`/`fab_status`, private bucket `fab-files` (50 MB) |
| `20261030000005_fab_default_payment_url.sql` | Default HelloAsso payment link |
| `20261124000006_fab_profiles_conseil.sql` | Requester profile and project frame, "conseil" (advice) service |
| `20261206000007_rgpd_retention_rights_audit.sql` | `closed_at`/`file_purged_at`/`anonymized_at`, closure trigger, `admin_access_log`, `is_admin()` requires `aal2`, deletion policies, `purge_expired_personal_data()` |

### 6.2 Model

```
intentions   news   projects   partners          (content, texts in jsonb {fr,en,pt})
contact_messages                                 (personal data: name, e-mail, message)
admins ──▶ auth.users                            (who is an admin; deleting the user deletes the row)
admin_access_log                                 (audit: who viewed/exported/deleted what)

fab_services 1──n fab_materials
fab_settings (single row: set-up fee, discounts per tier, quote validity)
fab_requests n──1 fab_services, n──1 fab_materials
fab_requests 1──n fab_request_events (timeline; public=false = internal note)
storage.objects (bucket fab-files, path <request_id>/<file>)
```

**`fab_requests`** — key columns: `reference` (`FAB-YYYY-NNNN`), `tracking_token` (48 hex, secret of the tracking link), `tier` (computed server-side), `profile`/`project_frame`, file and 3D analysis data (`bbox`, `volume_cm3`, `triangles`, `watertight`), `estimate_eur`, `quote` (jsonb), `payment_url`, `staff_notes`, `status`, `closed_at`, `file_purged_at`, `anonymized_at`.

### 6.3 Security in the database

- **RLS on every table.** Public reads only for published content and the catalogue.
- `private.is_admin()` (security definer): `auth.uid()` in `public.admins` **and** an `aal2` session (MFA). Without MFA even an admin sees nothing, including when querying PostgREST directly.
- `admin_access_log`: an admin can only insert as themself; nobody updates or deletes (except the yearly purge).
- `purge_expired_personal_data()`: executable by `service_role` only.

### 6.4 Retention periods (GDPR)

| Data | Period | Where |
|---|---|---|
| Contact messages | 3 years after receipt | SQL |
| Fabrication files | 6 months after closure | `retention.js` (Storage) |
| Tracking link | Disabled 6 months after closure | `public.js` (`TRACKING_DAYS_AFTER_CLOSURE`) |
| Abandoned request | Treated as closed after 1 year without activity | SQL |
| Closed request | Anonymised 3 years after closure | SQL |
| Audit log | 1 year | SQL |
| Backups | 14 days | restic |

**If a period changes**, also change `frontend/src/legal/content.js` (privacy policy) and `docs/rgpd/registre-des-traitements.md`.

---

## 7. Main flows

### 7.1 Contact message

```
Join.jsx ─(captcha solved in the browser)─▶ POST /api/contact  [x-altcha]
gateway: rate limit → requireCaptcha → proxy
contact: zod + name + honeypot → daily cap → insert contact_messages → email /send (async)
◀── 201 {id, created_at}
```

### 7.2 Fabrication request

1. `Fabrication.jsx` loads `GET /api/fabrication/catalog`.
2. The STL/OBJ/3MF file is analysed **in the browser** (`analyzeMesh.js`, three.js): dimensions, volume, triangles, closed mesh. The live estimate uses `frontend/src/fabrication/pricing.js` (mirror).
3. Multipart upload: `data` field (JSON) + `file`, with the captcha.
4. The service:
   - writes the temporary file to disk (`multer`, `os.tmpdir()/fabrics-uploads`, deleted when the response ends);
   - validates the JSON, applies the `FAB_DAILY_LIMIT` cap, checks that profile and frame are consistent;
   - computes the tier (`tierFor`), checks service, material and accepted extension;
   - uploads to Storage **always as `application/octet-stream`** (anti-XSS);
   - recomputes the estimate server-side, inserts `fab_requests` and the `submitted` event;
   - sends e-mails to the client and the team;
   - answers `{reference, token, estimate}`.
5. The client follows the request at `/:lang/fabrication/suivi/:token`.

### 7.3 Status lifecycle

Usual path (the service does not enforce the order: the team can move from any status to any other).

```
submitted ─▶ in_review ─▶ needs_info ─▶ in_review …
                      └─▶ quoted ─▶ paid ─▶ in_production ─▶ ready ─▶ delivered
any ─▶ rejected
```

- `POST /requests/:id/quote` stores the lines, computes `quoteTotals`, moves to `quoted` and e-mails the quote.
- `POST /requests/:id/status`: `needs_info` and `rejected` require a message; `needs_info`, `rejected` and `ready` notify the client by e-mail.
- `delivered`/`rejected` set `closed_at` (trigger); reopening clears it.
- Payment is manual: the team pastes the HelloAsso link and marks the request `paid`.

### 7.4 Admin login with MFA

```
/admin → e-mail/password login (supabase-js, aal1 session)
       → GET /api/auth/me → {isAdmin, mfa:false}
       → Mfa component: first time = TOTP enrolment (QR code); afterwards = challenge
       → aal2 session → me.mfa = true → back office
```

Lost phone? See [SECURITE-EXPLOITATION.md §1](../SECURITE-EXPLOITATION.md).

### 7.5 GDPR rights

`/admin/rgpd` tab (`PrivacyAdmin.jsx`): search by e-mail, JSON export, full erasure (the admin must retype the e-mail). Every action goes to `admin_access_log`. Written procedure: [rgpd/procedure-droits-des-personnes.md](../rgpd/procedure-droits-des-personnes.md).

### 7.6 Daily purge

`startRetentionJob()` in the fabrication service (on in production, or with `RETENTION_JOB=on`): 5 min after start-up, then every 24 h. Manually: `npm run purge -w services/fabrication`.

---

## 8. Front end

- **Routes per language**: `/:lang/...` with `fr`, `en`, `pt`. `/` redirects based on `localStorage.lang` or the browser language. Pages: `''` (Home), `services`, `actualites[/:slug]`, `projets/cshell`, `rejoindre`, `fabrication`, `fabrication/suivi/:token`, `mentions-legales`, `confidentialite`.
- **Admin** under `/admin/*` (lazy-loaded): `news`, `messages`, `fabrication`, `fabrication/:id`, `rgpd`.
- **UI strings** in `i18n/*.json`; **content** comes from the API already translated; **legal texts** in `legal/content.js`.
- **API**: everything goes through `api/client.js` (`request()` handles JSON/FormData, the token and the `x-altcha` header).
- **Captcha** (`components/Captcha.jsx`): queries `/api/captcha`; if enabled, loads the ALTCHA widget and the PBKDF2 worker through a Vite import (`?worker`) — compatible with the `worker-src 'self'` CSP.
- **Self-hosted fonts** (no Google Fonts). **CSP** without `unsafe-inline` for scripts: do not add inline scripts or CDNs.
- **Styling**: `tokens.css` (variables, light/dark theme), `global.css`, `fabrication.css`. Design described in [DESIGN.md](../../DESIGN.md).

---

## 9. Configuration (environment variables)

A single `.env` file at the root (template: `.env.example`). In production: `.env.production` (local, never committed) becomes `.env` on the server; Supabase secrets live in `.env.supabase`.

| Variable | Use |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Services' access to Supabase |
| `SUPABASE_PUBLIC_URL` | Public URL for signed links (self-hosted) |
| `*_PORT`, `*_SERVICE_URL` | Internal ports and addresses |
| `PUBLIC_SITE_URL`, `CORS_ORIGINS` | Links in e-mails, allowed origins |
| `INTERNAL_TOKEN` | Service→email secret (≥ 32 characters in production) |
| `LISTEN_HOST`, `GATEWAY_LISTEN_HOST` | Listening interface |
| `ALTCHA_HMAC_KEY` | Captcha key (empty = disabled) |
| `CONTACT_DAILY_LIMIT`, `FAB_DAILY_LIMIT` | Global caps per 24 h |
| `RETENTION_JOB` | `on`/`off` for the purge (default: production only) |
| `SMTP_*`, `MAIL_FROM`, `MAIL_TO`, `IMAP_*` | E-mail |
| `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Front end (public, embedded in the build) |

> Anything starting with `VITE_` ends up in public JavaScript. Never put a secret there.

---

## 10. Development and tests

```bash
npm install
cp .env.example .env        # fill it in
npm run dev                 # 5 services + Vite
npm test                    # unit tests (pricing, security, captcha)
npm run build               # front-end build
bash scripts/test.sh        # unit + build + smoke tests against the running stack
bash scripts/test.sh --write  # also creates a "Smoke Test" message/request
npm audit --omit=dev        # must report 0 vulnerabilities
```

**Testing against a local database** (recommended for schema changes): `npx supabase start` in a test folder holding a copy of the migrations, point `SUPABASE_URL`/keys to `http://127.0.0.1:54321`, enable TOTP in the CLI `config`. Never apply test migrations to the cloud project.

---

## 11. Deployment and operations

Everything goes through `scripts/deploy.sh` (settings in `deploy/deploy.env`):

| Command | Effect |
|---|---|
| `setup` | Installs Docker and log rotation, prepares the folder |
| `supabase [update]` | Installs/updates the self-hosted Supabase stack |
| `migrate` | Applies `supabase/migrations` through an SSH tunnel |
| `admin EMAIL` | Creates or promotes an admin |
| `backup` | Installs daily restic backups (encrypted, off the server) |
| *(no argument)* | Front-end build, upload, `docker compose up`, health check |
| `status`, `logs [svc]`, `down`, `ssh` | Operations |

Order on a new server: `setup` → `supabase` → `migrate` → `admin` → deploy → `backup`. Details in [DEPLOIEMENT.md](../../DEPLOIEMENT.md) and [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md).

---

## 12. Maintenance recipes

### Add a public route
1. Route in the right service (validation with `validate(schema)`, errors with `HttpError`).
2. If it needs extra protection (captcha, limit), declare it in the gateway **before** the generic proxy.
3. Function in `frontend/src/api/client.js`.
4. Test (unit or in `scripts/test.sh`).

### Add an admin route
1. In the service's `admin.js`; use `req.db` (acts as the admin, RLS on).
2. If it reads or deletes personal data: `logAccess(req.db, req.actor, 'action', id)` — and add the action to the `admin_access_log` `check` **through a migration**.
3. If RLS does not allow the operation, create the policy through a migration (never switch to `supabaseService()` to "work around" it).

### Change the schema
1. New migration `supabase/migrations/YYYYMMDDhhmmss_description.sql` (never edit one that has been applied).
2. `enable row level security` + policies on every new table.
3. Test on the local database; apply with `deploy.sh migrate`.
4. If it is personal data: retention period, GDPR export/erasure, record of processing, privacy policy.

### Add a language
`LOCALES` in `packages/shared`, `i18n/<code>.json` and its registration in `i18n/index.js`, key in the jsonb columns (new migration), texts in `legal/content.js` and `notify.js`, route in `App.jsx` (generated from `LANGUAGES`).

### Change prices, materials, discounts
Data: the `fab_materials` and `fab_settings` tables (through a migration, or the Supabase Studio if the team accepts unversioned data changes). Rules: `services/fabrication/src/pricing.js` **and** its mirror `frontend/src/fabrication/pricing.js`; run `npm test`.

### Add a request status
Enum `fab_status` (migration `alter type … add value`), `STATUSES` and `CLIENT_EMAIL` in `admin.js`, texts in `notify.js` (3 languages), steps and labels in the front end (`FabricationTrack.jsx`, admin, `i18n`). If it is a final state, include it in the `fab_requests_track_closure` trigger.

### Add a microservice
Folder `services/<name>` with `package.json` (dependency `@fabrics/shared`) and `src/server.js` using `createService`; entry in `docker-compose.yml` (`x-service` anchor), Supabase network in `docker-compose.prod.yml` if needed; proxy in the gateway; `dev` script in the root `package.json`; check in `/api/health`.

### Change the e-mail provider
Only the `SMTP_*` variables in `.env.production`, then `deploy.sh`. Update the list of processors ([rgpd/sous-traitants.md](../rgpd/sous-traitants.md)).

---

## 13. Architecture decisions

| Decision | Why | Cost |
|---|---|---|
| HTTP microservices instead of a monolith | Clear split between student teams; isolating e-mail protects the SMTP credentials | More processes; shared logic goes to `packages/shared` |
| Single gateway | One place for CORS, limits, auth, captcha | Single point of failure (acceptable at this scale) |
| Supabase (Auth + Postgres + Storage) | Login, RLS and file storage out of the box; self-hosted in production (data in the EU, under the association's control) | Heavy stack to maintain; update twice a year |
| RLS as the last line of defence | A bug in a service does not leak admin data | Policies to maintain for every new table |
| Mandatory MFA checked in the database | A leaked password is not enough | Reset procedure for lost phones |
| Self-hosted ALTCHA captcha | No cookies or third parties (GDPR), CSP-compatible | Weaker than reCAPTCHA against dedicated bots |
| 3D analysis in the browser | No server load; instant estimate | The server trusts the client's volume for the *estimate* (the final quote is manual) |
| Files always `octet-stream` + forced download | Prevents XSS through uploaded SVG/HTML | Admins cannot preview SVG in the browser |
| JavaScript without TypeScript | Easier learning curve for newcomers | Fewer guarantees; compensated by zod and tests |

---

## 14. Technical debt and planned work

- **One Postgres role per service** (today they all use `service_role`).
- **Antivirus** (ClamAV) on uploaded files.
- **E-mail confirmation** (double opt-in) for requesters.
- **In-memory captcha replay protection**: if the gateway ever runs as several instances, move it to the database or Redis.
- **In-memory rate limiting**: same issue with several instances.
- Automated **integration tests** against a local database (today: smoke tests + a manual script).
- **`main` branch**: old site (Express + SQLite), not audited — do not deploy.
- Large front-end chunk (three.js): split it with `manualChunks` if load time becomes a problem.

---

## 15. Quick troubleshooting

| Symptom | Where to look |
|---|---|
| `/api/health` 503 | Which service is `down`: `deploy.sh logs <svc>` |
| Admin stuck in an MFA loop | TOTP factor not verified; check `auth.mfa_factors`; phone clock |
| Admin signed in but empty lists | Session without `aal2` or user missing from `public.admins` (RLS returns nothing, not an error) |
| `Captcha required` | Front end without the widget (mismatched `ALTCHA_HMAC_KEY`, CSP blocking the worker) |
| Upload ends in 504 / "Unexpected end of form" | Proxy rewriting the multipart body (see the comment in `gateway/src/server.js`) |
| Download link does not open | Wrong `SUPABASE_PUBLIC_URL` or `/storage/v1/object/sign/*` route in Caddy |
| E-mails do not arrive | `email` service log (without `SMTP_HOST` it only prints); same `INTERNAL_TOKEN` in every service |
| 429 on the forms | Per-IP limits (production) or daily caps `*_DAILY_LIMIT` |
| Tracking link 404 | Request closed more than 6 months ago or anonymised (expected) |

---

## 16. Glossary

| Term | Meaning |
|---|---|
| **aal1 / aal2** | Supabase authentication level: password only / password + MFA |
| **RLS** | Row Level Security: per-row Postgres policies |
| **service_role** | Supabase key that bypasses RLS (server only) |
| **Tier** | Price tier: `etudiant` (student), `association`, `externe` (external) |
| **Cotisant** | Student who has paid the association's membership fee |
| **Tracking token** | Secret of a request's tracking link |
| **Honeypot** | Invisible field; if it is filled in, the sender is a bot |
| **ALTCHA** | Proof-of-work captcha, no cookies |
| **Kong** | API gateway of the Supabase stack (`supabase-api:8000`) |
| **restic** | Encrypted, deduplicated backup tool |
| **RGPD** | French name of the GDPR |
