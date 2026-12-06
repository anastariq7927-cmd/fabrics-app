# FabriCS 2.0 — Architecture et guide de maintenance

> Autres langues : [Português](../PT/ARQUITETURA.md) · [English](../EN/ARCHITECTURE.md)

Document de référence pour celles et ceux qui vont **maintenir, corriger ou faire évoluer** le code. Il explique comment les briques s'assemblent, pourquoi elles ont été conçues ainsi et où intervenir pour chaque type de changement.

| Document | Usage |
|---|---|
| [README.md](../../README.md) | Vue rapide et lancement |
| **ce document** | Architecture, flux, décisions et recettes de maintenance |
| [DEPLOIEMENT.md](../../DEPLOIEMENT.md), [SERVEUR.md](../../SERVEUR.md) | Mise en ligne et préparation du serveur |
| [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md) | Exploitation sécurisée : admins, MFA, sauvegardes, rotation des secrets |
| [AUDIT-RGPD-SECURITE.fr.md](../AUDIT-RGPD-SECURITE.fr.md) | Audit RGPD et sécurité, plan d'action |
| [rgpd/](../rgpd/) | Registre des traitements, sous-traitants, procédures |
| [latex/fabrics-documentation.pdf](latex/fabrics-documentation.pdf) | Version consolidée en PDF (LaTeX) |

---

## 1. Vue d'ensemble

La FabriCS est l'association de fabrication (impression 3D, découpe laser, CAO, électronique) des élèves de CentraleSupélec à Metz. Le site a trois fonctions :

1. **Vitrine** (fr/en/pt) : services, actualités, projet CShell, partenaires.
2. **Contact / adhésion** (`/rejoindre`) : formulaire qui enregistre le message et prévient l'équipe par e-mail.
3. **Demandes de fabrication** (`/fabrication`) : le client envoie un fichier, voit une estimation, suit sa demande grâce à un lien secret ; l'équipe trie, établit le devis et change le statut dans un back-office (`/admin`).

### Pile technique

| Couche | Technologie |
|---|---|
| Front-end | Vite 6, React 19 (JSX, sans TypeScript), React Router 7, i18next, three.js, Font Awesome, ALTCHA (captcha) |
| Back-end | Node 22, Express 4, microservices HTTP, zod 4 (validation), http-proxy-middleware, helmet, express-rate-limit, multer, nodemailer |
| Données | PostgreSQL via Supabase (Auth, PostgREST, Storage), RLS sur toutes les tables |
| Production | Docker Compose, Caddy 2.8 (HTTPS automatique, en-têtes de sécurité), Supabase auto-hébergé sur le même serveur, restic (sauvegardes) |
| Monorepo | npm workspaces : `frontend`, `packages/*`, `services/*` |

### Principes qui guident le code

- **Le navigateur ne parle qu'à la passerelle** (`/api`). Seules exceptions : la connexion admin (Supabase Auth) et le téléchargement des fichiers par lien signé.
- **La base est le dernier rempart.** Même si un service a un bug, la RLS (`private.is_admin()`) décide qui lit quoi. Les routes admin exécutent les requêtes *en tant qu'utilisateur* (`supabaseAsUser`), pas avec la clé de service.
- **Un seul service parle SMTP** (`email`). Les autres le sollicitent en HTTP avec `INTERNAL_TOKEN`.
- **Le schéma ne change que par migration** (`supabase/migrations/`), jamais par du SQL ponctuel.
- **Les règles métier font foi côté serveur** (prix, tranche tarifaire, formats acceptés). Le front ne fait que les reproduire pour l'aperçu.
- **Les données personnelles ont une durée de vie** : une tâche quotidienne supprime ou anonymise ce qui a expiré (RGPD).

---

## 2. Plan du dépôt

```
fabrics-app/
├─ frontend/                 Site React (Vite)
│  └─ src/
│     ├─ api/client.js       Tous les appels HTTP à la passerelle
│     ├─ lib/supabase.js     Client Supabase (connexion admin uniquement)
│     ├─ i18n/               fr.json, en.json, pt.json + détection de la langue
│     ├─ pages/              Pages publiques (Home, Services, News, CShell, Join, Fabrication, FabricationTrack, Legal…)
│     ├─ admin/              Back-office (connexion + MFA, actualités, messages, file de fabrication, inspection, RGPD)
│     ├─ fabrication/        Visionneuse 3D, analyse de maillage, prix (miroir), éléments du formulaire
│     ├─ components/         Layout, Nav, Footer, Captcha, Blocks, Reveal, CarScene, Icon
│     ├─ legal/content.js    Mentions légales et politique de confidentialité (3 langues)
│     └─ styles/             tokens.css (couleurs/thème), global.css, fabrication.css
├─ packages/shared/          Code commun des services (@fabrics/shared)
├─ services/
│  ├─ gateway/   :4000       Point d'entrée : proxy, auth, MFA, captcha, limitation de débit, santé
│  ├─ content/   :4001       Contenu public + admin (actualités, messages, RGPD)
│  ├─ contact/   :4002       Formulaire de contact
│  ├─ email/     :4003       Envoi SMTP (interne)
│  ├─ fabrication/ :4004     Demandes de fabrication, Storage, devis, conservation
│  └─ Dockerfile             Image unique, paramétrée par ARG SERVICE
├─ supabase/migrations/      Schéma, RLS, données initiales, évolutions (ordre chronologique)
├─ deploy/
│  ├─ Caddyfile              Proxy public, HTTPS, CSP et en-têtes
│  ├─ supabase/              Surcharge du docker-compose de Supabase auto-hébergé
│  ├─ backup/                Script de sauvegarde restic
│  └─ deploy.env.example     Adresse du serveur, utilisateur SSH, domaine
├─ scripts/                  deploy.sh (tout le serveur), start.sh, test.sh
├─ docker-compose.yml        Les 5 services
├─ docker-compose.prod.yml   + Caddy (web), réseau Supabase, passerelle non exposée
├─ run.sh, fabrics, fabrics.cmd   Raccourcis lancer/tester/déployer (Linux/macOS/Windows)
└─ docs/                     Cette documentation (PT, FR, EN), audit, RGPD
```

---

## 3. Architecture à l'exécution

### 3.1 Développement

```
Navigateur ──▶ Vite :5173 (front, rechargement à chaud)
    │
    └──HTTP /api──▶ gateway :4000 ──▶ content :4001 ──┐
                         │          ├─▶ contact :4002 ─┼──▶ Supabase (cloud de dev ou pile locale)
                         │          └─▶ fabrication :4004
                         │                   │  └──HTTP + INTERNAL_TOKEN──▶ email :4003 ──▶ SMTP
                         └─ /api/captcha, /api/auth/me, /api/health
```

- `npm run dev` (ou `./run.sh`, `fabrics start`) démarre les 5 services et Vite avec `concurrently`.
- Tous lisent **un unique `.env` à la racine** (`packages/shared` charge `../../../.env` ; Vite utilise `envDir: '..'`).
- Hors Docker, les services n'écoutent que sur `127.0.0.1` (personne sur le réseau de l'école ne les atteint). `./run.sh --host` n'expose que Vite et la passerelle.

### 3.2 Production

```
Internet ──443──▶ Caddy (web) ──┬─ /api/*                      ──▶ gateway:4000 ──▶ services internes
                                ├─ /auth/v1/*                  ──▶ supabase-api:8000 (Kong)
                                ├─ /storage/v1/object/sign/*   ──▶ supabase-api:8000 (téléchargement forcé)
                                └─ reste                       ──▶ /srv (build du front, SPA)

Réseau Docker « default »  : web, gateway, content, contact, fabrication, email
Réseau externe fabrics_net : web, gateway, content, contact, fabrication + pile Supabase (supabase-api, supabase-db…)
PostgreSQL et Kong n'écoutent que sur 127.0.0.1 du serveur.
```

- Seul Caddy publie des ports (80/443). La passerelle n'est pas exposée (`ports: !reset []`).
- `email` n'est pas sur le réseau Supabase : il n'a besoin que du SMTP.
- `SUPABASE_URL` désigne l'adresse interne (`http://supabase-api:8000`) ; `SUPABASE_PUBLIC_URL` l'adresse publique. `toPublicSupabaseUrl()` réécrit les liens signés remis au navigateur.

---

## 4. Paquet partagé (`packages/shared`)

Tout ce que plusieurs services utilisent. Une modification ici touche tous les services.

| Export | Rôle |
|---|---|
| `createService(name)` | Crée l'app Express avec `/health`, JSON 1 Mo, gestion d'erreur uniforme (`{error, details}`) et `listen(port)` sur le bon hôte (`LISTEN_HOST` ou 127.0.0.1/0.0.0.0) |
| `supabaseService()` | Client avec la clé `service_role` (contourne la RLS). **Uniquement** pour les écritures des visiteurs anonymes et les tâches |
| `supabasePublic()` | Client avec la clé publique (soumis à la RLS) |
| `supabaseAsUser(token)` | Client qui agit en tant qu'admin connecté : la RLS décide |
| `validate(schema, source)` | Middleware zod. Le corps validé remplace `req.body` ; la query va dans `req.validated` |
| `HttpError`, `asyncHandler` | Erreurs avec statut ; capture des promesses rejetées |
| `PERSON_NAME` | Regex de nom de personne (lettres de tout alphabet, sans chiffres, URL ni HTML) |
| `safeEqual`, `internalToken()` | Comparaison de secrets en temps constant ; refuse un `INTERNAL_TOKEN` < 32 caractères en production |
| `escapeLike` | Échappe `%`, `_`, `\` dans les filtres `ilike` |
| `logAccess(db, email, action, subject)` | Écrit dans `admin_access_log` en tant qu'admin (RLS) |
| `FAB_BUCKET`, `LOCALES`, `t()`, `resolveLocale()` | Constantes et aides de langue (`{fr,en,pt}` en jsonb) |
| `toPublicSupabaseUrl`, `bearerToken`, `requireEnv` | Utilitaires |

Tests : `packages/shared/test/security.test.js`.

---

## 5. Services

### 5.1 gateway (`services/gateway`, :4000)

Seul service joignable par le navigateur.

| Route publique | Destination | Protections |
|---|---|---|
| `GET /api/captcha`, `GET /api/captcha/challenge` | local (`captcha.js`) | 60 req/15 min |
| `/api/content/*` | content | — |
| `POST /api/contact` | contact `/messages` | 5 req/15 min par IP + captcha |
| `POST /api/fabrication/requests` | fabrication | 10 req/h par IP + captcha |
| `/api/fabrication/*` | fabrication | — |
| `GET /api/auth/me` | local | JWT valide |
| `/api/admin/fabrication/*` | fabrication `/admin/*` | admin + MFA (aal2) |
| `/api/admin/*` | content `/admin/*` | admin + MFA (aal2) |
| `GET /api/health` | agrège le `/health` de tous | — |

- **`auth.js`** : valide le JWT auprès de Supabase (`auth.getUser`), consulte `public.admins`, lit le claim `aal` du jeton. `requireAdmin` répond 403 sans MFA. L'e-mail de l'admin est transmis dans `x-admin-email` (l'en-tête venant du client est toujours supprimé) pour le journal d'audit.
- **`captcha.js`** : ALTCHA v2 (preuve de travail PBKDF2, sans cookie ni tiers). Clé `ALTCHA_HMAC_KEY` (sans clé = captcha désactivé, acceptable seulement en dev). La charge utile arrive dans l'en-tête `x-altcha` ; les signatures déjà utilisées sont gardées dans une `Map` en mémoire (anti-rejeu ; remise à zéro au redémarrage, acceptable car le défi expire en 10 min).
- **Proxy** : `express.json()` consomme le corps ; `fixRequestBody` ne le réécrit **que** si le body-parser l'a lu (`req._body`). Les envois multipart passent en flux — ne pas y toucher sans tester un envoi de fichier (voir le commentaire dans le code).
- **Limitation de débit en production uniquement** (`NODE_ENV=production`), pour ne pas bloquer le développement ni `scripts/test.sh`.

### 5.2 content (`services/content`, :4001)

| Route | Description |
|---|---|
| `GET /intentions`, `/news`, `/news/:slug`, `/projects/:slug`, `/partners` | Contenu public, déjà traduit selon `locale` |
| `GET/POST /admin/news`, `PATCH/DELETE /admin/news/:id` | CRUD des actualités |
| `GET /admin/messages`, `PATCH/DELETE /admin/messages/:id` | Boîte de messages (statut `new/read/archived`, suppression journalisée) |
| `GET /admin/data-subject?email=` | Export RGPD (messages + demandes + événements, sans `tracking_token` ni `staff_notes`) |
| `DELETE /admin/data-subject?email=` | Effacement RGPD (fichiers du Storage, demandes, messages) |

### 5.3 contact (`services/contact`, :4002)

`POST /messages` : valide (zod + `PERSON_NAME` + pot de miel `website`), applique le plafond global `CONTACT_DAILY_LIMIT` (200/24 h), enregistre dans `contact_messages` avec la clé de service et demande au service `email` de prévenir l'équipe (avec le `replyTo` du visiteur). Un échec d'e-mail **ne** fait **pas** échouer la requête : le message est déjà enregistré.

### 5.4 email (`services/email`, :4003)

`POST /send` `{to?, subject, text, html?, replyTo?}`. Exige `x-internal-token` égal à `INTERNAL_TOKEN` (comparaison en temps constant, échec fermé). Sans `SMTP_HOST`, il se contente d'écrire dans la console — utile en dev. Destinataire par défaut : `MAIL_TO` (ou `SMTP_USER`).

### 5.5 fabrication (`services/fabrication`, :4004)

| Fichier | Rôle |
|---|---|
| `public.js` | `GET /catalog`, `POST /requests` (multipart), `GET /track/:token` |
| `admin.js` | File, détail (+ lien signé), devis, statut, notes, suppression |
| `pricing.js` | **Source de vérité du prix** (`estimate`, `quoteTotals`, `tierFor`) — testé |
| `catalog.js` | Lit services, matériaux et paramètres (`fab_services`, `fab_materials`, `fab_settings`) |
| `notify.js` | E-mails au client (fr/en/pt) et à l'équipe, via le service `email` |
| `retention.js` | Purge quotidienne RGPD (fichiers + `purge_expired_personal_data()`) |

---

## 6. Base de données

### 6.1 Migrations

| Fichier | Contenu |
|---|---|
| `20261022000001_schema.sql` | `intentions`, `news` (+ enum `news_source`), `projects`, `partners`, `contact_messages` (+ enum `message_status`), `admins`, trigger `touch_updated_at` |
| `20261022000002_rls.sql` | `private.is_admin()`, RLS et politiques de lecture publique / écriture admin |
| `20261022000003_seed.sql` | Textes actuels du site dans les 3 langues |
| `20261022000004_fabrication.sql` | `fab_services`, `fab_materials`, `fab_settings`, `fab_requests`, `fab_request_events`, enums `fab_tier`/`fab_status`, bucket privé `fab-files` (50 Mo) |
| `20261030000005_fab_default_payment_url.sql` | Lien de paiement HelloAsso par défaut |
| `20261124000006_fab_profiles_conseil.sql` | Profil du demandeur et cadre du projet, service « conseil » |
| `20261206000007_rgpd_retention_rights_audit.sql` | `closed_at`/`file_purged_at`/`anonymized_at`, trigger de clôture, `admin_access_log`, `is_admin()` exige `aal2`, politiques de suppression, `purge_expired_personal_data()` |

### 6.2 Modèle

```
intentions   news   projects   partners          (contenu, textes en jsonb {fr,en,pt})
contact_messages                                 (données personnelles : nom, e-mail, message)
admins ──▶ auth.users                            (qui est admin ; supprimer l'utilisateur supprime la ligne)
admin_access_log                                 (audit : qui a consulté/exporté/supprimé quoi)

fab_services 1──n fab_materials
fab_settings (ligne unique : frais fixes, remises par tranche, validité du devis)
fab_requests n──1 fab_services, n──1 fab_materials
fab_requests 1──n fab_request_events (historique ; public=false = note interne)
storage.objects (bucket fab-files, chemin <request_id>/<fichier>)
```

**`fab_requests`** — colonnes importantes : `reference` (`FAB-AAAA-NNNN`), `tracking_token` (48 hex, secret du lien de suivi), `tier` (calculé côté serveur), `profile`/`project_frame`, données du fichier et de l'analyse 3D (`bbox`, `volume_cm3`, `triangles`, `watertight`), `estimate_eur`, `quote` (jsonb), `payment_url`, `staff_notes`, `status`, `closed_at`, `file_purged_at`, `anonymized_at`.

### 6.3 Sécurité dans la base

- **RLS sur toutes les tables.** Lecture publique uniquement du contenu publié et du catalogue.
- `private.is_admin()` (security definer) : `auth.uid()` dans `public.admins` **et** session `aal2` (MFA). Sans MFA, même un admin ne voit rien, y compris en interrogeant PostgREST directement.
- `admin_access_log` : un admin n'insère qu'en son nom ; personne ne modifie ni ne supprime (sauf la purge annuelle).
- `purge_expired_personal_data()` : exécutable uniquement par `service_role`.

### 6.4 Durées de conservation (RGPD)

| Donnée | Durée | Où |
|---|---|---|
| Messages de contact | 3 ans après réception | SQL |
| Fichiers de fabrication | 6 mois après la clôture | `retention.js` (Storage) |
| Lien de suivi | Désactivé 6 mois après la clôture | `public.js` (`TRACKING_DAYS_AFTER_CLOSURE`) |
| Demande abandonnée | Considérée close après 1 an sans activité | SQL |
| Demande close | Anonymisée 3 ans après la clôture | SQL |
| Journal d'audit | 1 an | SQL |
| Sauvegardes | 14 jours | restic |

**Si une durée change**, modifier aussi `frontend/src/legal/content.js` (politique de confidentialité) et `docs/rgpd/registre-des-traitements.md`.

---

## 7. Flux principaux

### 7.1 Message de contact

```
Join.jsx ─(captcha résolu dans le navigateur)─▶ POST /api/contact  [x-altcha]
gateway : limitation → requireCaptcha → proxy
contact : zod + nom + pot de miel → plafond quotidien → insert contact_messages → email /send (asynchrone)
◀── 201 {id, created_at}
```

### 7.2 Demande de fabrication

1. `Fabrication.jsx` charge `GET /api/fabrication/catalog`.
2. Le fichier STL/OBJ/3MF est analysé **dans le navigateur** (`analyzeMesh.js`, three.js) : dimensions, volume, triangles, maillage fermé. L'estimation en direct utilise `frontend/src/fabrication/pricing.js` (miroir).
3. Envoi multipart : champ `data` (JSON) + `file`, avec captcha.
4. Le service :
   - écrit le fichier temporaire sur disque (`multer`, `os.tmpdir()/fabrics-uploads`, supprimé en fin de réponse) ;
   - valide le JSON, applique le plafond `FAB_DAILY_LIMIT`, vérifie la cohérence profil/cadre ;
   - calcule la tranche (`tierFor`), vérifie service, matériau et extension acceptés ;
   - envoie au Storage **toujours en `application/octet-stream`** (anti-XSS) ;
   - recalcule l'estimation côté serveur, insère `fab_requests` et l'événement `submitted` ;
   - envoie les e-mails au client et à l'équipe ;
   - répond `{reference, token, estimate}`.
5. Le client suit sa demande sur `/:lang/fabrication/suivi/:token`.

### 7.3 Cycle des statuts

Parcours habituel (le service n'impose pas l'ordre : l'équipe peut passer de n'importe quel statut à n'importe quel autre).

```
submitted ─▶ in_review ─▶ needs_info ─▶ in_review …
                      └─▶ quoted ─▶ paid ─▶ in_production ─▶ ready ─▶ delivered
n'importe lequel ─▶ rejected
```

- `POST /requests/:id/quote` enregistre les lignes, calcule `quoteTotals`, passe en `quoted` et envoie le devis par e-mail.
- `POST /requests/:id/status` : `needs_info` et `rejected` exigent un message ; `needs_info`, `rejected` et `ready` préviennent le client par e-mail.
- `delivered`/`rejected` renseignent `closed_at` (trigger) ; une réouverture le remet à zéro.
- Le paiement est manuel : l'équipe colle le lien HelloAsso et passe la demande en `paid`.

### 7.4 Connexion admin avec MFA

```
/admin → connexion e-mail/mot de passe (supabase-js, session aal1)
       → GET /api/auth/me → {isAdmin, mfa:false}
       → composant Mfa : 1re fois = enrôlement TOTP (QR code) ; ensuite = défi
       → session aal2 → me.mfa = true → back-office
```

Téléphone perdu ? Voir [SECURITE-EXPLOITATION.md §1](../SECURITE-EXPLOITATION.md).

### 7.5 Droits RGPD

Onglet `/admin/rgpd` (`PrivacyAdmin.jsx`) : recherche par e-mail, export JSON, effacement complet (l'admin doit ressaisir l'e-mail). Chaque action va dans `admin_access_log`. Procédure écrite : [rgpd/procedure-droits-des-personnes.md](../rgpd/procedure-droits-des-personnes.md).

### 7.6 Purge quotidienne

`startRetentionJob()` dans le service fabrication (actif en production, ou avec `RETENTION_JOB=on`) : 5 min après le démarrage puis toutes les 24 h. Manuellement : `npm run purge -w services/fabrication`.

---

## 8. Front-end

- **Routes par langue** : `/:lang/...` avec `fr`, `en`, `pt`. `/` redirige selon `localStorage.lang` ou la langue du navigateur. Pages : `''` (Home), `services`, `actualites[/:slug]`, `projets/cshell`, `rejoindre`, `fabrication`, `fabrication/suivi/:token`, `mentions-legales`, `confidentialite`.
- **Admin** sous `/admin/*` (chargé à la demande) : `news`, `messages`, `fabrication`, `fabrication/:id`, `rgpd`.
- **Textes d'interface** dans `i18n/*.json` ; le **contenu** arrive de l'API déjà traduit ; **textes légaux** dans `legal/content.js`.
- **API** : tout passe par `api/client.js` (`request()` gère JSON/FormData, jeton et en-tête `x-altcha`).
- **Captcha** (`components/Captcha.jsx`) : interroge `/api/captcha` ; s'il est actif, charge le widget ALTCHA et le worker PBKDF2 par import Vite (`?worker`) — compatible avec la CSP `worker-src 'self'`.
- **Polices** auto-hébergées (pas de Google Fonts). **CSP** sans `unsafe-inline` pour les scripts : n'ajouter ni script inline ni CDN.
- **Style** : `tokens.css` (variables, thème clair/sombre), `global.css`, `fabrication.css`. Design décrit dans [DESIGN.md](../../DESIGN.md).

---

## 9. Configuration (variables d'environnement)

Fichier unique `.env` à la racine (modèle : `.env.example`). En production : `.env.production` (local, jamais commité) devient `.env` sur le serveur ; les secrets Supabase sont dans `.env.supabase`.

| Variable | Usage |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Accès des services à Supabase |
| `SUPABASE_PUBLIC_URL` | URL publique des liens signés (auto-hébergé) |
| `*_PORT`, `*_SERVICE_URL` | Ports et adresses internes |
| `PUBLIC_SITE_URL`, `CORS_ORIGINS` | Liens dans les e-mails, origines autorisées |
| `INTERNAL_TOKEN` | Secret service→email (≥ 32 caractères en production) |
| `LISTEN_HOST`, `GATEWAY_LISTEN_HOST` | Interface d'écoute |
| `ALTCHA_HMAC_KEY` | Clé du captcha (vide = désactivé) |
| `CONTACT_DAILY_LIMIT`, `FAB_DAILY_LIMIT` | Plafonds globaux sur 24 h |
| `RETENTION_JOB` | `on`/`off` pour la purge (par défaut : production seulement) |
| `SMTP_*`, `MAIL_FROM`, `MAIL_TO`, `IMAP_*` | E-mail |
| `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Front (publiques, intégrées au build) |

> Tout ce qui commence par `VITE_` finit dans le JavaScript public. N'y mettez jamais de secret.

---

## 10. Développement et tests

```bash
npm install
cp .env.example .env        # à compléter
npm run dev                 # 5 services + Vite
npm test                    # tests unitaires (prix, sécurité, captcha)
npm run build               # build du front
bash scripts/test.sh        # unitaires + build + tests de fumée sur la pile lancée
bash scripts/test.sh --write  # crée aussi un message/une demande « Smoke Test »
npm audit --omit=dev        # doit afficher 0 vulnérabilité
```

**Tester sur une base locale** (recommandé pour les changements de schéma) : `npx supabase start` dans un dossier de test contenant une copie des migrations, pointer `SUPABASE_URL`/les clés vers `http://127.0.0.1:54321`, activer le TOTP dans la `config` du CLI. N'appliquez jamais de migrations de test sur le projet cloud.

---

## 11. Déploiement et exploitation

Tout passe par `scripts/deploy.sh` (configuration dans `deploy/deploy.env`) :

| Commande | Effet |
|---|---|
| `setup` | Installe Docker, la rotation des journaux, prépare le dossier |
| `supabase [update]` | Installe/met à jour la pile Supabase auto-hébergée |
| `migrate` | Applique `supabase/migrations` via un tunnel SSH |
| `admin EMAIL` | Crée ou promeut un admin |
| `backup` | Installe les sauvegardes restic quotidiennes (chiffrées, hors du serveur) |
| *(sans argument)* | Build du front, envoi, `docker compose up`, contrôle de santé |
| `status`, `logs [svc]`, `down`, `ssh` | Exploitation |

Ordre sur un serveur neuf : `setup` → `supabase` → `migrate` → `admin` → déploiement → `backup`. Détails dans [DEPLOIEMENT.md](../../DEPLOIEMENT.md) et [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md).

---

## 12. Recettes de maintenance

### Ajouter une route publique
1. Route dans le bon service (validation avec `validate(schema)`, erreurs avec `HttpError`).
2. Si une protection supplémentaire est nécessaire (captcha, limite), la déclarer dans la passerelle **avant** le proxy générique.
3. Fonction dans `frontend/src/api/client.js`.
4. Test (unitaire ou dans `scripts/test.sh`).

### Ajouter une route admin
1. Dans le `admin.js` du service ; utiliser `req.db` (agit en tant qu'admin, RLS active).
2. Si elle lit ou supprime des données personnelles : `logAccess(req.db, req.actor, 'action', id)` — et ajouter l'action au `check` de `admin_access_log` **par migration**.
3. Si la RLS n'autorise pas l'opération, créer la politique par migration (ne jamais passer à `supabaseService()` pour « contourner »).

### Modifier le schéma
1. Nouvelle migration `supabase/migrations/AAAAMMJJhhmmss_description.sql` (ne jamais modifier une migration déjà appliquée).
2. `enable row level security` + politiques sur toute nouvelle table.
3. Tester sur la base locale ; appliquer avec `deploy.sh migrate`.
4. Si c'est une donnée personnelle : durée de conservation, export/effacement RGPD, registre des traitements, politique de confidentialité.

### Ajouter une langue
`LOCALES` dans `packages/shared`, `i18n/<code>.json` et déclaration dans `i18n/index.js`, clé dans les colonnes jsonb (nouvelle migration), textes dans `legal/content.js` et `notify.js`, route dans `App.jsx` (générée à partir de `LANGUAGES`).

### Changer prix, matériaux, remises
Données : tables `fab_materials` et `fab_settings` (par migration, ou via le Studio Supabase si l'équipe accepte des changements de données hors versionnement). Règles : `services/fabrication/src/pricing.js` **et** son miroir `frontend/src/fabrication/pricing.js` ; lancer `npm test`.

### Ajouter un statut de demande
Enum `fab_status` (migration `alter type … add value`), `STATUSES` et `CLIENT_EMAIL` dans `admin.js`, textes dans `notify.js` (3 langues), étapes et libellés côté front (`FabricationTrack.jsx`, admin, `i18n`). S'il s'agit d'un état final, l'inclure dans le trigger `fab_requests_track_closure`.

### Ajouter un microservice
Dossier `services/<nom>` avec `package.json` (dépendance `@fabrics/shared`) et `src/server.js` utilisant `createService` ; entrée dans `docker-compose.yml` (ancre `x-service`), réseau Supabase dans `docker-compose.prod.yml` si nécessaire ; proxy dans la passerelle ; script `dev` dans le `package.json` racine ; contrôle dans `/api/health`.

### Changer de fournisseur e-mail
Uniquement les variables `SMTP_*` dans `.env.production`, puis `deploy.sh`. Mettre à jour la liste des sous-traitants ([rgpd/sous-traitants.md](../rgpd/sous-traitants.md)).

---

## 13. Décisions d'architecture

| Décision | Pourquoi | Coût |
|---|---|---|
| Microservices HTTP plutôt qu'un monolithe | Découpage clair entre équipes d'élèves ; l'e-mail isolé protège les identifiants SMTP | Plus de processus ; la logique commune va dans `packages/shared` |
| Passerelle unique | Un seul endroit pour CORS, limites, auth, captcha | Point unique de défaillance (acceptable à cette échelle) |
| Supabase (Auth + Postgres + Storage) | Connexion, RLS et fichiers clés en main ; auto-hébergé en production (données dans l'UE, sous le contrôle de l'association) | Pile lourde à maintenir ; mettre à jour 2×/an |
| RLS comme dernier rempart | Un bug dans un service ne fait pas fuir les données admin | Politiques à maintenir pour chaque nouvelle table |
| MFA obligatoire vérifiée dans la base | Un mot de passe divulgué ne suffit pas | Procédure de réinitialisation en cas de téléphone perdu |
| Captcha ALTCHA auto-hébergé | Ni cookie ni tiers (RGPD), compatible CSP | Protection plus faible que reCAPTCHA contre des robots dédiés |
| Analyse 3D dans le navigateur | Aucune charge serveur ; estimation instantanée | Le serveur fait confiance au volume envoyé par le client pour l'*estimation* (le devis final est manuel) |
| Fichiers toujours en `octet-stream` + téléchargement forcé | Empêche les XSS via SVG/HTML envoyés | L'admin ne prévisualise pas les SVG dans le navigateur |
| JavaScript sans TypeScript | Courbe d'apprentissage pour les nouveaux | Moins de garanties ; compensé par zod et les tests |

---

## 14. Dette technique et évolutions prévues

- **Rôles Postgres par service** (aujourd'hui tous utilisent `service_role`).
- **Antivirus** (ClamAV) sur les fichiers envoyés.
- **Confirmation de l'e-mail** (double opt-in) des demandeurs.
- **Anti-rejeu du captcha en mémoire** : s'il y a un jour plusieurs instances de la passerelle, le déplacer dans la base ou dans Redis.
- **Limitation de débit en mémoire** : même problème avec plusieurs instances.
- **Tests d'intégration** automatisés sur une base locale (aujourd'hui : tests de fumée + scénario manuel).
- **Branche `main`** : ancien site (Express + SQLite), non audité — ne pas déployer.
- Gros chunk du front (three.js) : découper avec `manualChunks` si le temps de chargement gêne.

---

## 15. Diagnostic rapide

| Symptôme | Où regarder |
|---|---|
| `/api/health` 503 | Quel service est `down` : `deploy.sh logs <svc>` |
| L'admin boucle sur l'écran MFA | Facteur TOTP non vérifié ; vérifier `auth.mfa_factors` ; horloge du téléphone |
| Admin connecté mais liste vide | Session sans `aal2` ou utilisateur absent de `public.admins` (la RLS renvoie du vide, pas une erreur) |
| `Captcha required` | Front sans widget (`ALTCHA_HMAC_KEY` divergente, CSP bloquant le worker) |
| Envoi de fichier en 504 / « Unexpected end of form » | Proxy qui réécrit le corps multipart (voir le commentaire dans `gateway/src/server.js`) |
| Le lien de téléchargement ne s'ouvre pas | `SUPABASE_PUBLIC_URL` erroné ou route `/storage/v1/object/sign/*` dans Caddy |
| Les e-mails n'arrivent pas | Journal du service `email` (sans `SMTP_HOST` il ne fait qu'afficher) ; même `INTERNAL_TOKEN` partout |
| 429 sur les formulaires | Limites par IP (production) ou plafonds quotidiens `*_DAILY_LIMIT` |
| Lien de suivi en 404 | Demande close depuis plus de 6 mois ou anonymisée (comportement attendu) |

---

## 16. Glossaire

| Terme | Signification |
|---|---|
| **aal1 / aal2** | Niveau d'authentification Supabase : mot de passe seul / mot de passe + MFA |
| **RLS** | Row Level Security : politiques Postgres par ligne |
| **service_role** | Clé Supabase qui contourne la RLS (serveur uniquement) |
| **Tier** | Tranche tarifaire : `etudiant`, `association`, `externe` |
| **Cotisant** | Élève à jour de sa cotisation à l'association |
| **Tracking token** | Secret du lien de suivi d'une demande |
| **Pot de miel** | Champ invisible ; s'il est rempli, c'est un robot |
| **ALTCHA** | Captcha par preuve de travail, sans cookie |
| **Kong** | Passerelle d'API de la pile Supabase (`supabase-api:8000`) |
| **restic** | Outil de sauvegarde chiffrée et dédupliquée |
