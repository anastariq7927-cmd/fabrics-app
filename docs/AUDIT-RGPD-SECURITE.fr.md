# Audit RGPD et sécurité — FabriCS 2.0

**Périmètre :** branche `deployServer` (commit `e1a6a6b`) : `services/*`, `packages/shared`, `frontend/`, `supabase/migrations/*`, `deploy/*`, `scripts/deploy.sh`, `DEPLOIEMENT.md`. Les autres branches ont seulement été analysées pour y rechercher des secrets commités.
**Date :** 04/12/2026
**Méthode :** revue statique du code et de la configuration, `npm audit --omit=dev`, analyse de l'historique git à la recherche de secrets et de données personnelles. Aucun test n'a été mené sur un serveur de production.

---

## 1. Synthèse

La base technique est solide pour un projet étudiant : RLS activée sur toutes les tables, bucket de fichiers privé avec liens signés de 10 min, clé `service_role` uniquement côté serveur, validation avec zod, limitation de débit, inscription publique désactivée dans l'Auth, PostgreSQL n'écoutant que sur `127.0.0.1`, secrets générés aléatoirement avec `chmod 600`. Aucun secret réel n'est commité, sur aucune branche.

**Côté RGPD, le site n'est pas encore conforme.** Les manques relèvent surtout de la **documentation et des processus**, pas du code :

| # | Manque | Gravité |
|---|---|---|
| R1 | Aucune politique de confidentialité ni information art. 13 sur les deux formulaires ; aucunes *mentions légales* (LCEN) | **Élevée** |
| R2 | Aucune durée de conservation : messages, demandes et fichiers 3D sont conservés indéfiniment | **Élevée** |
| R3 | Aucun moyen d'exercer les droits (accès, effacement, rectification) ; `contact_messages` ne peut même pas être supprimée par l'application | **Élevée** |
| R4 | Base légale erronée dans le formulaire de fabrication (consentement obligatoire et groupé) | Moyenne |
| R5 | Google Fonts chargé depuis les serveurs de Google (adresse IP transférée aux États-Unis) | Moyenne |
| R6 | Pas de registre des activités de traitement (art. 30), pas de liste des sous-traitants, pas de procédure en cas de violation de données (art. 33) | Moyenne |

**Côté sécurité, un risque élevé est à corriger avant la mise en production :**

| # | Manque | Gravité |
|---|---|---|
| S1 | XSS stockée : un fichier envoyé par le public est servi sur le **même domaine** que le site, avec le Content-Type choisi par l'attaquant, et la session admin est stockée dans `localStorage` sans CSP. Conséquence possible : prise de contrôle du compte admin et fuite de toutes les données personnelles | **Élevée** |
| S2 | 6 dépendances avec une vulnérabilité élevée, dont `http-proxy-middleware` (*request smuggling* précisément avec `fixRequestBody`, utilisé par la passerelle) et `nodemailer` | **Élevée** |
| S3 | Comptes admin sans MFA, mot de passe de 8 caractères minimum | Moyenne |
| S4 | Le formulaire public envoie un e-mail à n'importe quelle adresse avec un texte contrôlé par l'attaquant (spam/hameçonnage sous votre nom de domaine) et accepte 50 Mo en mémoire par demande | Moyenne |
| S5 | Sauvegardes non chiffrées, sur le même serveur, copie externe uniquement manuelle | Moyenne |
| S6 | Pas de CSP ni de protection contre le *clickjacking* sur le front-end | Moyenne |
| S7 | Le service e-mail accepte les appels sans jeton si `INTERNAL_TOKEN` est vide | Faible (le déploiement exige la variable) |

Le plan de correction par priorité figure en **section 5**.

---

## 2. Cartographie des données personnelles

| Traitement | Données | Où | Qui y accède | Durée actuelle |
|---|---|---|---|---|
| Formulaire « Rejoindre » (contact) | nom, e-mail, intention, message libre, langue | `public.contact_messages` + e-mail envoyé à la boîte `MAIL_TO` | admins | **indéfinie** |
| Demande de fabrication | nom, e-mail, téléphone, structure, profil (étudiant cotisant/non cotisant, personnel interne, entreprise…), cadre du projet, nom de l'association, notes libres, fichier de conception, échéance, devis | `public.fab_requests`, bucket `fab-files`, e-mail à l'équipe et au demandeur | admins ; le demandeur via le jeton de suivi | **indéfinie** |
| Historique de la demande | messages échangés, e-mail de l'admin ayant agi (`actor`) | `public.fab_request_events` | admins ; événements `public` visibles par le demandeur | **indéfinie** |
| Comptes admin | e-mail, empreinte du mot de passe, journaux GoTrue | `auth.users` (Supabase) | superutilisateur de la base | indéfinie |
| Paiement | (non stocké) redirection vers HelloAsso | HelloAsso | HelloAsso (responsable de traitement distinct) | — |
| Préférence de langue | `lang` | `localStorage` du navigateur | — | — |
| Journaux techniques | IP (limitation de débit, Caddy, GoTrue), erreurs | mémoire / journaux Docker | personnes ayant accès au serveur | rotation Docker (non configurée) |
| Sauvegardes | copie intégrale de la base et des fichiers | `/var/backups/fabrics` (même serveur) | root | 14 jours ✅ |

Remarques :

- Les fichiers 3D/CAO peuvent contenir de la **propriété intellectuelle** d'entreprises et de laboratoires (profil `entreprise_collectivite`). Ce ne sont pas des données personnelles, mais ils appellent la même protection et une durée de suppression.
- Le champ `notes` et le message de contact sont du texte libre : tout peut y arriver, y compris des données sensibles. L'information RGPD doit demander de ne pas en saisir.
- Aucun cookie de traçage ni outil d'audience. `lang` (préférence) et la session Supabase de l'admin sont strictement nécessaires et **exemptés de bandeau de consentement** (CNIL, recommandation « cookies » de 2020). ✅

---

## 3. Conformité RGPD

### R1 — Information des personnes (art. 12 à 14) et mentions légales — **Élevée**

- `frontend/src/pages/Join.jsx` (formulaire de contact) : **aucun** texte d'information.
- `frontend/src/pages/Fabrication.jsx:692-697` : deux cases à cocher, sans lien vers une politique ni mention du responsable, de la finalité, de la durée, des destinataires ou des droits.
- `frontend/src/components/Footer.jsx` : aucun lien « Mentions légales » ni « Politique de confidentialité ».

**À faire :**
1. Créer la page `/{lang}/confidentialite` (FR obligatoire ; EN/PT recommandés) avec : identité du responsable (l'association FabriCS Metz : nom, RNA/SIRET, siège, contact), contact pour les questions de confidentialité, finalités et base légale de chaque traitement (tableau de la section 2), destinataires et sous-traitants (hébergement, SMTP, HelloAsso), durées, droits (accès, rectification, effacement, opposition, limitation, portabilité), droit de réclamation auprès de la **CNIL**, transferts hors UE (aucun, après R5).
2. Créer la page `/{lang}/mentions-legales` (art. 6-III de la LCEN) : éditeur, directeur de la publication, hébergeur (nom, adresse, téléphone).
3. Ajouter une information courte sous chaque formulaire, par exemple : *« Vos données sont traitées par l'association FabriCS pour répondre à votre demande et conservées 3 ans. Vous pouvez exercer vos droits à [contact]. En savoir plus »*.
4. Ajouter les deux liens dans le pied de page.

### R2 — Limitation de la conservation (art. 5.1.e) — **Élevée**

Aucune table n'a de durée de conservation et aucune tâche ne supprime quoi que ce soit. Les jetons de suivi n'expirent jamais.

**Durées proposées** (alignées sur les référentiels de la CNIL pour la gestion des clients et prospects) :

| Donnée | Durée en base active | Ensuite |
|---|---|---|
| `contact_messages` | 3 ans après le dernier contact | suppression |
| `fab_requests` (données d'identification) | 3 ans après le statut `delivered`/`rejected` | anonymisation (nom, e-mail, téléphone, structure, notes → null) et conservation des statistiques |
| Fichiers du bucket `fab-files` | 6 mois après `delivered`/`rejected` | suppression du Storage |
| Jeton de suivi | 6 mois après la clôture | invalidation |
| Pièces comptables (si l'association émet des factures) | 10 ans (art. L123-22 du Code de commerce) | — le paiement se fait sur HelloAsso |
| Sauvegardes | 14 jours ✅ | — |

**Mise en œuvre :** une migration avec la fonction `private.purge_expired()` et une planification (extension `pg_cron`, ou cron sur le serveur appelant `psql`). Le Storage doit être nettoyé via l'API (`storage.from('fab-files').remove()`), et non par un `DELETE` sur `storage.objects` : le plus propre est un petit script dans le service `fabrication`, lancé par le cron. Respecter la règle du `CLAUDE.md` : tout passe par une migration versionnée.

### R3 — Droits des personnes (art. 15 à 21) — **Élevée**

- `contact_messages` : les politiques RLS n'autorisent que `select` et `update`. **Il n'existe aucune politique de `delete`**, et l'API admin (`services/content/src/admin.js`) n'a pas de route de suppression. Aujourd'hui, une demande d'effacement ne peut être traitée qu'en SQL manuel, en superutilisateur.
- `fab_requests` : la RLS autorise `all` aux admins, mais il n'existe ni route ni bouton de suppression ; les fichiers ne sont pas supprimés non plus.
- Aucune adresse dédiée à ces demandes.

**À faire :**
1. Migration : `create policy "admins delete messages" on public.contact_messages for delete to authenticated using ((select private.is_admin()));`
2. Routes admin `DELETE /api/admin/messages/:id` et `DELETE /api/admin/fabrication/requests/:id` (cette dernière supprime aussi le fichier du bucket et les événements, déjà en `on delete cascade`).
3. Une route d'export (droit d'accès / portabilité) : `GET /api/admin/data-subject?email=`, qui renvoie en JSON tout ce qui concerne une adresse e-mail.
4. Une procédure écrite : délai de réponse d'**un mois** (art. 12.3), vérification d'identité proportionnée (réponse envoyée à la même adresse e-mail), registre des demandes.

### R4 — Base légale du formulaire de fabrication (art. 6 et 7) — Moyenne

La case `consentData` (*« J'accepte le stockage de mon fichier et de mes données pour le traitement de la demande »*) est **obligatoire** pour envoyer le formulaire. Un consentement qui conditionne le service n'est pas « libre » (art. 7.4, considérant 43). Il n'est d'ailleurs pas nécessaire : conserver le fichier et l'e-mail pour établir le devis et fabriquer la pièce relève de **mesures précontractuelles** (art. 6.1.b).

**À faire :** indiquer la base 6.1.b dans la politique de confidentialité ; remplacer la case par un texte d'information, ou la conserver sous la forme « J'ai lu la politique de confidentialité » (`consent_at` devient alors une preuve d'information, et non de consentement). Pour le contact, la base est l'**intérêt légitime** (6.1.f) à répondre aux personnes qui écrivent.

### R5 — Google Fonts (transfert hors UE) — Moyenne

`frontend/index.html` charge `fonts.googleapis.com` / `fonts.gstatic.com` : chaque visite transmet l'adresse IP du visiteur à Google, sans base légale. Cette pratique a déjà été sanctionnée (LG München, 20/01/2022) et la CNIL s'est prononcée dans le même sens.

**À faire :** héberger les polices soi-même (`@fontsource/*` via npm, ou les fichiers `.woff2` dans `frontend/public/fonts`). Cela supprime aussi une dépendance tierce dans la CSP (S6).

### R6 — Documentation obligatoire (art. 28, 30, 33) — Moyenne

1. **Registre des activités de traitement (art. 30).** Obligatoire même pour une petite association dès lors que le traitement n'est pas occasionnel (c'est le cas). Le modèle simplifié de la CNIL suffit ; le tableau de la section 2 sert de point de départ.
2. **Sous-traitants (art. 28).** Les lister et conserver le contrat/DPA de chacun : hébergeur du serveur, fournisseur SMTP et, si le projet cloud `ircemdwccpjfrpyikwds.supabase.co` (présent dans `.env.example`) reçoit encore des données réelles, Supabase Inc. (vérifier la **région UE** et accepter le DPA, ou désactiver ce projet). HelloAsso est responsable de traitement distinct pour le paiement.
3. **Violation de données (art. 33 et 34).** Rédiger une procédure : qui décide, notification à la CNIL sous **72 h**, registre interne des incidents, y compris ceux qui ne sont pas notifiés.
4. **Responsable et référent.** Préciser que le responsable de traitement est l'association, et non CentraleSupélec, et désigner un référent RGPD (un DPO n'est pas obligatoire ici). Si l'école fournit des données (listes de membres/cotisants), formaliser cela par une convention.
5. **Renouvellement de l'équipe (propre aux associations étudiantes).** Revoir la liste `public.admins` à chaque changement de bureau et supprimer les comptes des personnes parties.

### Points positifs

- Minimisation raisonnable : téléphone et structure facultatifs, champs conditionnels effacés côté serveur (`public.js` : `profile_other`, `frame_other`… ne sont enregistrés que lorsqu'ils s'appliquent).
- Le tarif est calculé côté serveur et non accepté depuis le client.
- La page de suivi expose le strict minimum et utilise `Cache-Control: no-store`.
- Aucun traceur ; aucun bandeau cookies n'est nécessaire.
- Sauvegardes avec rotation sur 14 jours et test de restauration documenté.

---

## 4. Sécurité (art. 32 et bonnes pratiques)

### S1 — XSS stockée via les fichiers envoyés → prise de contrôle du compte admin — **Élevée**

**Enchaînement :**
1. `services/fabrication/src/public.js` enregistre le fichier avec `contentType: file.mimetype`, **déclaré par le client**. Seule l'extension est vérifiée. Un attaquant peut envoyer `piece.svg` (accepté par `laser` et `conseil`) contenant un `<script>`, ou `x.pdf` avec `Content-Type: text/html`.
2. `deploy/Caddyfile` expose `/storage/v1/object/sign/*` **sur le même domaine** que le site.
3. Le lien signé fourni à l'admin (`admin.js`, `createSignedUrl(path, 600)`) ne force pas le téléchargement.
4. supabase-js conserve la session admin dans `localStorage`, et il n'y a pas de `Content-Security-Policy`.

Si un admin ouvre le lien dans un onglet (clic molette, « ouvrir dans un nouvel onglet », lien collé), le script s'exécute sur l'origine du site, lit le jeton de session et peut appeler `/api/admin/*` : **toutes les données personnelles et tous les fichiers sont exposés**. Le bouton actuel porte l'attribut `download`, ce qui réduit la probabilité sans l'éliminer. *À valider en préproduction* : envoyer un SVG inoffensif (`<svg onload="alert(document.domain)">`) et l'ouvrir via le lien de l'admin.

**Correction (en plusieurs couches) :**
```js
// public.js — ne jamais faire confiance au type MIME du client
.upload(filePath, file.buffer, { contentType: 'application/octet-stream', upsert: false })
// admin.js — Content-Disposition: attachment
.createSignedUrl(request.file_path, 600, { download: request.file_name })
```
- Dans le Caddyfile, pour `/storage/v1/object/sign/*` : `header Content-Security-Policy "sandbox; default-src 'none'"` et `header Content-Disposition attachment`.
- Idéalement, servir le Storage sur un **sous-domaine distinct** (`files.fabrics…`), pour que le fichier ne s'exécute jamais sur l'origine du site.
- CSP globale (S6).

### S2 — Dépendances vulnérables — **Élevée**

`npm audit --omit=dev` : **6 élevées, 1 modérée**.

| Paquet | Pourquoi c'est important ici |
|---|---|
| `http-proxy-middleware` | *« smuggles a second request when fixRequestBody runs before body arrival »* : c'est exactement le schéma de `services/gateway/src/server.js`. Risque de contournement de `requireAdmin` |
| `nodemailer` | injection de commande SMTP et envoi vers un mauvais domaine |
| `follow-redirects`, `zod`, `react-router(-dom)`, `i18next` | déni de service / *prototype pollution* |

**Correction :** `npm audit fix` (ou mise à jour manuelle des versions), lancer `scripts/test.sh` et activer **Dependabot** sur GitHub (ou lancer `npm audit` dans la CI).

### S3 — Authentification admin — Moyenne

- Mot de passe de 8 caractères minimum (`scripts/deploy.sh:328`), sans MFA. Un seul compte admin compromis donne accès à tout.
- **Correction :** activer le TOTP dans GoTrue (`GOTRUE_MFA_TOTP_ENROLL_ENABLED=true`, `GOTRUE_MFA_TOTP_VERIFY_ENABLED=true`), exiger le niveau AAL2 dans `private.is_admin()` (`and (auth.jwt()->>'aal') = 'aal2'`) via une migration, ajouter l'écran d'enrôlement MFA dans `AdminApp.jsx` et porter le minimum à 12 caractères (`GOTRUE_PASSWORD_MIN_LENGTH=12`).

### S4 — Abus des formulaires publics — Moyenne

- `POST /api/fabrication/requests` envoie un e-mail **à l'adresse saisie**, commençant par *« Bonjour {name} »*, où `name` accepte jusqu'à 120 caractères libres (une URL d'hameçonnage, par exemple). La limite est de 10/h par IP ; avec plusieurs IP, cela devient un canal de spam sous votre nom de domaine (et nuit à la réputation SMTP/SPF).
- `multer.memoryStorage()` avec 50 Mo : 10 envois simultanés atteignent 500 Mo de RAM ; 10 fichiers/h/IP finissent par remplir le disque.
- Le formulaire de fabrication n'a pas de *honeypot* (celui de contact en a un).

**Correction :** *honeypot* et captcha respectueux de la vie privée (Cloudflare Turnstile, ou une preuve de travail comme ALTCHA, auto-hébergeable et sans cookies) ; double confirmation de l'e-mail avant d'envoyer des messages ou de conserver le fichier ; plafond global d'envois par jour ; `multer.diskStorage` dans un répertoire temporaire ; validation du nom (`/^[\p{L}\p{M}' .-]+$/u`) ; antivirus (ClamAV) sur les fichiers avant qu'un admin ne les ouvre dans SolidWorks/KiCad.

### S5 — Sauvegardes — Moyenne

`DEPLOIEMENT.md` (étape 12) : dump en clair et archive tar dans `/var/backups/fabrics`, sur le même disque ; la copie externe n'est qu'une recommandation.

**Correction :** `restic` (ou `borg`) avec chiffrement vers une destination externe **dans l'UE** (par ex. Scaleway/OVH Object Storage), clé conservée hors du serveur, test de restauration trimestriel consigné.

### S6 — En-têtes HTTP du front-end — Moyenne

`helmet()` ne protège que les réponses de `/api`. Le HTML servi par Caddy n'a ni `Content-Security-Policy`, ni `frame-ancestors`/`X-Frame-Options` (`/admin` peut être intégré dans une iframe : *clickjacking*), ni `Permissions-Policy`. Le HSTS n'a pas `includeSubDomains`.

**Correction (Caddyfile, bloc `header`) :**
```
Content-Security-Policy "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
X-Frame-Options DENY
Permissions-Policy "camera=(), microphone=(), geolocation=()"
Strict-Transport-Security "max-age=31536000; includeSubDomains"
```
(À tester avec la visionneuse 3D : three.js peut avoir besoin de `blob:` dans `connect-src`.)

### S7 — Service e-mail interne — Faible

`services/email/src/server.js` : `req.headers['x-internal-token'] !== process.env.INTERNAL_TOKEN`. Si la variable est absente, un appel sans en-tête passe (`undefined !== undefined` est faux). Le service accepte n'importe quel `to` : c'est un relais ouvert pour quiconque atteint le port 4003. En production, il reste sur le réseau Docker interne et `deploy.sh` exige la variable, mais en développement les services écoutent sur `0.0.0.0` (réseau local, wifi de l'école).

**Correction :** refuser le démarrage si `INTERNAL_TOKEN` fait moins de 32 caractères ; comparer avec `crypto.timingSafeEqual` ; en développement, `app.listen(port, '127.0.0.1')`.

### Autres points (faible gravité)

| # | Point | Correction |
|---|---|---|
| S8 | `data/app.db*` (SQLite de l'ancien site, avec les tables `staff.password_hash` et `sessions`) est versionné. Les deux commits ont été vérifiés : **la base est vide**, aucun e-mail ni empreinte | `git rm --cached data/app.db*` et ajouter `data/*.db*` au `.gitignore` |
| S9 | Tous les services utilisent la clé `service_role` (qui ignore la RLS) ; compromettre un seul service donne accès à toute la base | À terme, un rôle Postgres dédié par service, avec des `grant` minimaux |
| S10 | Clés JWT valables 10 ans (`deploy.sh:172`), sans procédure de rotation | Documenter la rotation de `JWT_SECRET` (qui régénère anon/service) en cas d'incident |
| S11 | Serveur : `DEPLOY_USER=root` par défaut, rien sur le durcissement SSH | Utilisateur non root avec sudo, `PasswordAuthentication no`, `PermitRootLogin no`, `fail2ban`, `unattended-upgrades` |
| S12 | Pas de journal des **consultations** (qui a consulté quelle demande) ; les écritures sont déjà tracées dans `fab_request_events.actor` ✅ | Enregistrer `GET /admin/requests/:id` (admin, id, date) dans une table d'audit conservée 1 an |
| S13 | `create_admin` interpole `$email` dans le SQL (`deploy.sh:339`) | Usage réservé à l'opérateur ; valider le format de l'e-mail au préalable |
| S14 | Journaux Docker sans rotation (ils peuvent contenir des IP et des erreurs avec des données) | `logging: { driver: local, options: { max-size: 10m, max-file: "3" } }` dans le compose |
| S15 | La branche `main` contient encore l'ancien site (Express + SQLite, session/CSRF). Elle n'a pas été auditée ici | Si elle est encore en production, l'auditer ou la désactiver |

### Points positifs en sécurité

- RLS sur **toutes** les tables ; `private.is_admin()` en `security definer` avec `search_path = ''`, hors du schéma exposé.
- La passerelle valide le JWT **et** les services interrogent la base en tant qu'utilisateur (double barrière).
- L'en-tête `x-admin-email` est supprimé avant d'être défini (impossible d'usurper l'auteur d'une action).
- Le filtre PostgREST du champ de recherche admin est nettoyé (`[%,()]`), ce qui empêche l'injection de filtre.
- Jeton de suivi de 192 bits, vérifié par expression régulière ; nom de fichier nettoyé et chemin préfixé par un UUID (pas de *path traversal*).
- Bucket privé, liens signés de 10 min, limite de 50 Mo.
- `DISABLE_SIGNUP=true`, connexions anonymes et par téléphone désactivées dans GoTrue.
- Postgres et Kong uniquement sur `127.0.0.1` ; le Studio n'est accessible que par tunnel SSH ; les conteneurs tournent sous l'utilisateur `node` (non root).
- Secrets générés avec `crypto.randomBytes`, `.env*` dans le `.gitignore` et le `.dockerignore` ; aucun secret réel dans l'historique d'aucune branche.

---

## 5. Plan d'action par priorité

### Avant la mise en production (bloquant)
> **État (06/12/2026) :** points 1 à 5 mis en œuvre ; Caddyfile validé avec l'image `caddy:2.8`. Il reste à compléter les champs `[À COMPLÉTER]` dans `frontend/src/legal/content.js`.

1. **S1** : `contentType` fixe, `createSignedUrl(..., { download })`, en-têtes `sandbox` dans Caddy.
2. **S2** : `npm audit fix` et tests.
3. **R1** : pages *Politique de confidentialité* et *Mentions légales*, information sous les formulaires, liens dans le pied de page.
4. **R5** : héberger les polices soi-même.
5. **S6** : CSP + `frame-ancestors`.

### Premier mois
> **État (06/12/2026) :** points 6 à 11 mis en œuvre et testés de bout en bout sur une pile Supabase locale (migration `20261206000007`, tâche de purge dans `services/fabrication/src/retention.js`, onglet admin *RGPD*, double authentification obligatoire vérifiée aussi par la RLS, captcha ALTCHA sans tiers, documents dans `docs/rgpd/`). Les documents RGPD contiennent des champs `[À COMPLÉTER]` (responsable, DPA signés).

6. **R2** : migration de conservation + cron de purge (base et Storage).
7. **R3** : politique de `delete` sur `contact_messages`, routes de suppression et d'export, procédure écrite.
8. **R4** : corriger la base légale et le texte des cases à cocher.
9. **S3** : MFA TOTP obligatoire pour les admins.
10. **S4** : *honeypot* et captcha sur le formulaire de fabrication, validation du nom, `diskStorage`.
11. **R6** : registre des traitements, liste des sous-traitants et DPA, procédure en cas de violation.

### Premier trimestre
> **État (06/12/2026) :** S5 prêt sous forme de script (`bash scripts/deploy.sh backup`, restic), pas encore exécuté sur le serveur. S7, rotation des journaux, utilisateur `deploy`, jeton interne robuste et plafonds journaliers faits. Reportés et documentés dans [SECURITE-EXPLOITATION.md](SECURITE-EXPLOITATION.md) §6 : rôles Postgres par service (S9), antivirus sur les fichiers, double confirmation de l'e-mail, branche `main`.

12. **S5** : sauvegardes chiffrées hors du serveur (UE) et test de restauration.
13. **S7 à S14** : durcissements de moindre gravité.
14. Processus : revoir `public.admins` à chaque changement de bureau ; Dependabot ; refaire cet audit une fois par an.

---

*Cette analyse technique ne remplace pas un avis juridique. Pour les textes légaux définitifs (politique de confidentialité, mentions légales), il est conseillé de les faire relire par le service juridique ou le DPO de CentraleSupélec.*
