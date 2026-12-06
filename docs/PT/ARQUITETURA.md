# FabriCS 2.0 — Arquitetura e guia de manutenção

> Outras línguas: [Français](../FR/ARCHITECTURE.md) · [English](../EN/ARCHITECTURE.md)

Documento de referência para quem vai **manter, corrigir ou evoluir** o código. Explica como as peças se encaixam, por que foram feitas assim e onde mexer para cada tipo de mudança.

| Documento | Para quê |
|---|---|
| [README.md](../../README.md) | Visão rápida e como rodar |
| **este documento** | Arquitetura, fluxos, decisões e receitas de manutenção |
| [DEPLOIEMENT.md](../../DEPLOIEMENT.md), [SERVEUR.md](../../SERVEUR.md) | Colocar no ar e preparar o servidor |
| [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md) | Operação segura: admins, MFA, backups, rotação de segredos |
| [AUDIT-RGPD-SECURITE.md](../AUDIT-RGPD-SECURITE.md) | Auditoria RGPD e segurança, plano de ação |
| [rgpd/](../rgpd/) | Registro de tratamentos, subcontratantes, procedimentos |
| [latex/fabrics-documentacao.pdf](latex/fabrics-documentacao.pdf) | Versão consolidada em PDF (LaTeX) |

---

## 1. Visão geral

A FabriCS é a associação de fabricação (impressão 3D, corte laser, CAD, eletrônica) dos alunos da CentraleSupélec em Metz. O site tem três funções:

1. **Vitrine** (fr/en/pt): serviços, notícias, projeto CShell, parceiros.
2. **Contato / adesão** (`/rejoindre`): formulário que grava a mensagem e avisa a equipe por e-mail.
3. **Pedidos de fabricação** (`/fabrication`): o cliente envia um arquivo, vê uma estimativa, acompanha o pedido por um link secreto; a equipe faz a triagem, o orçamento e muda o status num back office (`/admin`).

### Pilha técnica

| Camada | Tecnologia |
|---|---|
| Front-end | Vite 6, React 19 (JSX, sem TypeScript), React Router 7, i18next, three.js, Font Awesome, ALTCHA (captcha) |
| Back-end | Node 22, Express 4, microserviços HTTP, zod 4 (validação), http-proxy-middleware, helmet, express-rate-limit, multer, nodemailer |
| Dados | PostgreSQL via Supabase (Auth, PostgREST, Storage), RLS em todas as tabelas |
| Produção | Docker Compose, Caddy 2.8 (HTTPS automático, cabeçalhos de segurança), Supabase self-hosted no mesmo servidor, restic (backups) |
| Monorepo | npm workspaces: `frontend`, `packages/*`, `services/*` |

### Princípios que guiam o código

- **O navegador só fala com o gateway** (`/api`). A única exceção é o login admin (Supabase Auth) e o download de arquivos por link assinado.
- **A base é a última barreira.** Mesmo que um serviço tenha um bug, a RLS (`private.is_admin()`) decide quem lê o quê. As rotas admin executam as consultas *como o usuário* (`supabaseAsUser`), não com a chave de serviço.
- **Só um serviço fala SMTP** (`email`). Os outros pedem por HTTP com `INTERNAL_TOKEN`.
- **Schema só por migration** (`supabase/migrations/`), nunca SQL solto.
- **Regras de negócio autoritativas no servidor** (preço, faixa tarifária, formatos aceitos). O front só espelha para a pré-visualização.
- **Dados pessoais têm prazo**: um job diário apaga ou anonimiza o que expirou (RGPD).

---

## 2. Mapa do repositório

```
fabrics-app/
├─ frontend/                 Site React (Vite)
│  └─ src/
│     ├─ api/client.js       Todas as chamadas HTTP ao gateway
│     ├─ lib/supabase.js     Cliente Supabase (só login admin)
│     ├─ i18n/               fr.json, en.json, pt.json + detecção de idioma
│     ├─ pages/              Páginas públicas (Home, Services, News, CShell, Join, Fabrication, FabricationTrack, Legal…)
│     ├─ admin/              Back office (login + MFA, notícias, mensagens, fila de fabricação, inspeção, RGPD)
│     ├─ fabrication/        Visualizador 3D, análise de malha, preço (espelho), peças do formulário
│     ├─ components/         Layout, Nav, Footer, Captcha, Blocks, Reveal, CarScene, Icon
│     ├─ legal/content.js    Textos de Mentions légales e Politique de confidentialité (3 idiomas)
│     └─ styles/             tokens.css (cores/tema), global.css, fabrication.css
├─ packages/shared/          Código comum dos serviços (@fabrics/shared)
├─ services/
│  ├─ gateway/   :4000       Porta de entrada: proxy, auth, MFA, captcha, rate limit, health
│  ├─ content/   :4001       Conteúdo público + admin (notícias, mensagens, RGPD)
│  ├─ contact/   :4002       Formulário de contato
│  ├─ email/     :4003       Envio SMTP (interno)
│  ├─ fabrication/ :4004     Pedidos de fabricação, Storage, orçamento, retenção
│  └─ Dockerfile             Imagem única, parametrizada por ARG SERVICE
├─ supabase/migrations/      Schema, RLS, seed, evoluções (ordem por timestamp)
├─ deploy/
│  ├─ Caddyfile              Proxy público, HTTPS, CSP e cabeçalhos
│  ├─ supabase/              Override do docker-compose do Supabase self-hosted
│  ├─ backup/                Script de backup restic
│  └─ deploy.env.example     Endereço do servidor, usuário SSH, domínio
├─ scripts/                  deploy.sh (tudo do servidor), start.sh, test.sh
├─ docker-compose.yml        Os 5 serviços
├─ docker-compose.prod.yml   + Caddy (web), rede do Supabase, sem porta exposta no gateway
├─ run.sh, fabrics, fabrics.cmd   Atalhos para rodar/testar/deploy (Linux/macOS/Windows)
└─ docs/                     Esta documentação, auditoria, RGPD
```

---

## 3. Arquitetura em execução

### 3.1 Desenvolvimento

```
Navegador ──▶ Vite :5173 (front, hot reload)
    │
    └──HTTP /api──▶ gateway :4000 ──▶ content :4001 ──┐
                         │          ├─▶ contact :4002 ─┼──▶ Supabase (nuvem de dev ou pilha local)
                         │          └─▶ fabrication :4004
                         │                   │  └──HTTP + INTERNAL_TOKEN──▶ email :4003 ──▶ SMTP
                         └─ /api/captcha, /api/auth/me, /api/health
```

- `npm run dev` (ou `./run.sh`, `fabrics start`) sobe os 5 serviços e o Vite com `concurrently`.
- Todos leem **um único `.env` na raiz** (`packages/shared` carrega `../../../.env`; o Vite usa `envDir: '..'`).
- Fora do Docker os serviços escutam só em `127.0.0.1` (ninguém da rede da escola os alcança). `./run.sh --host` expõe só o Vite e o gateway.

### 3.2 Produção

```
Internet ──443──▶ Caddy (web) ──┬─ /api/*                      ──▶ gateway:4000 ──▶ serviços internos
                                ├─ /auth/v1/*                  ──▶ supabase-api:8000 (Kong)
                                ├─ /storage/v1/object/sign/*   ──▶ supabase-api:8000 (download forçado)
                                └─ resto                       ──▶ /srv (build do front, SPA)

Rede Docker "default"  : web, gateway, content, contact, fabrication, email
Rede externa fabrics_net: web, gateway, content, contact, fabrication + pilha Supabase (supabase-api, supabase-db…)
PostgreSQL e Kong do Supabase só escutam em 127.0.0.1 do servidor.
```

- Só Caddy publica portas (80/443). O gateway não é exposto (`ports: !reset []`).
- `email` não entra na rede do Supabase: só precisa do SMTP.
- `SUPABASE_URL` aponta para o endereço interno (`http://supabase-api:8000`); `SUPABASE_PUBLIC_URL` é o endereço público. `toPublicSupabaseUrl()` reescreve os links assinados entregues ao navegador.

---

## 4. Pacote compartilhado (`packages/shared`)

Tudo o que mais de um serviço usa. Mudar aqui afeta todos os serviços.

| Export | Função |
|---|---|
| `createService(name)` | Cria o app Express com `/health`, JSON 1 MB, tratamento de erro padronizado (`{error, details}`) e `listen(port)` no host certo (`LISTEN_HOST` ou 127.0.0.1/0.0.0.0) |
| `supabaseService()` | Cliente com a chave `service_role` (ignora a RLS). **Só** para escritas de visitantes anônimos e jobs |
| `supabasePublic()` | Cliente com a chave pública (sujeito à RLS) |
| `supabaseAsUser(token)` | Cliente que age como o admin logado: a RLS decide |
| `validate(schema, source)` | Middleware zod. Corpo validado substitui `req.body`; query vai para `req.validated` |
| `HttpError`, `asyncHandler` | Erros com status; captura de promessas rejeitadas |
| `PERSON_NAME` | Regex de nome de pessoa (letras de qualquer alfabeto, sem dígitos, URL ou HTML) |
| `safeEqual`, `internalToken()` | Comparação de segredos em tempo constante; recusa `INTERNAL_TOKEN` < 32 caracteres em produção |
| `escapeLike` | Escapa `%`, `_`, `\` em filtros `ilike` |
| `logAccess(db, email, action, subject)` | Grava em `admin_access_log` como o admin (RLS) |
| `FAB_BUCKET`, `LOCALES`, `t()`, `resolveLocale()` | Constantes e helpers de idioma (`{fr,en,pt}` em jsonb) |
| `toPublicSupabaseUrl`, `bearerToken`, `requireEnv` | Utilitários |

Testes: `packages/shared/test/security.test.js`.

---

## 5. Serviços

### 5.1 gateway (`services/gateway`, :4000)

Único serviço que o navegador alcança.

| Rota pública | Destino | Proteções |
|---|---|---|
| `GET /api/captcha`, `GET /api/captcha/challenge` | local (`captcha.js`) | 60 req/15 min |
| `/api/content/*` | content | — |
| `POST /api/contact` | contact `/messages` | 5 req/15 min por IP + captcha |
| `POST /api/fabrication/requests` | fabrication | 10 req/h por IP + captcha |
| `/api/fabrication/*` | fabrication | — |
| `GET /api/auth/me` | local | JWT válido |
| `/api/admin/fabrication/*` | fabrication `/admin/*` | admin + MFA (aal2) |
| `/api/admin/*` | content `/admin/*` | admin + MFA (aal2) |
| `GET /api/health` | agrega `/health` de todos | — |

- **`auth.js`**: valida o JWT no Supabase (`auth.getUser`), consulta `public.admins`, lê o claim `aal` do token. `requireAdmin` responde 403 sem MFA. O e-mail do admin é repassado em `x-admin-email` (o cabeçalho vindo do cliente é sempre removido) para o log de auditoria.
- **`captcha.js`**: ALTCHA v2 (prova de trabalho PBKDF2, sem cookie, sem terceiro). Chave `ALTCHA_HMAC_KEY` (sem chave = captcha desligado, aceitável só em dev). O payload chega no cabeçalho `x-altcha`; assinaturas já usadas ficam num `Map` em memória (anti-replay; zera ao reiniciar, o que é aceitável porque o desafio expira em 10 min).
- **Proxy**: `express.json()` consome o corpo; `fixRequestBody` o reescreve **só** se o body-parser leu (`req._body`). Uploads multipart passam em stream — não mexer nisso sem testar upload (ver comentário no código).
- **Rate limits só em produção** (`NODE_ENV=production`), para não travar o desenvolvimento e o `scripts/test.sh`.

### 5.2 content (`services/content`, :4001)

| Rota | Descrição |
|---|---|
| `GET /intentions`, `/news`, `/news/:slug`, `/projects/:slug`, `/partners` | Conteúdo público, já traduzido pelo `locale` |
| `GET/POST /admin/news`, `PATCH/DELETE /admin/news/:id` | CRUD de notícias |
| `GET /admin/messages`, `PATCH/DELETE /admin/messages/:id` | Caixa de mensagens (status `new/read/archived`, exclusão registrada) |
| `GET /admin/data-subject?email=` | Exportação RGPD (mensagens + pedidos + eventos, sem `tracking_token` nem `staff_notes`) |
| `DELETE /admin/data-subject?email=` | Apagamento RGPD (arquivos do Storage, pedidos, mensagens) |

### 5.3 contact (`services/contact`, :4002)

`POST /messages`: valida (zod + `PERSON_NAME` + honeypot `website`), aplica o teto global `CONTACT_DAILY_LIMIT` (200/24 h), grava em `contact_messages` com a chave de serviço e pede ao `email` para avisar a equipe (com `replyTo` do visitante). Falha de e-mail **não** derruba o pedido: a mensagem já está salva.

### 5.4 email (`services/email`, :4003)

`POST /send` `{to?, subject, text, html?, replyTo?}`. Exige `x-internal-token` igual a `INTERNAL_TOKEN` (comparação em tempo constante, falha fechada). Sem `SMTP_HOST`, só registra no console — útil em dev. Destinatário padrão: `MAIL_TO` (ou `SMTP_USER`).

### 5.5 fabrication (`services/fabrication`, :4004)

| Arquivo | Papel |
|---|---|
| `public.js` | `GET /catalog`, `POST /requests` (multipart), `GET /track/:token` |
| `admin.js` | Fila, detalhe (+ link assinado), orçamento, status, notas, exclusão |
| `pricing.js` | **Fonte da verdade do preço** (`estimate`, `quoteTotals`, `tierFor`) — testado |
| `catalog.js` | Lê serviços, materiais e configurações (`fab_services`, `fab_materials`, `fab_settings`) |
| `notify.js` | E-mails ao cliente (fr/en/pt) e à equipe, via serviço `email` |
| `retention.js` | Purga diária RGPD (arquivos + `purge_expired_personal_data()`) |

---

## 6. Banco de dados

### 6.1 Migrations

| Arquivo | Conteúdo |
|---|---|
| `20261022000001_schema.sql` | `intentions`, `news` (+ enum `news_source`), `projects`, `partners`, `contact_messages` (+ enum `message_status`), `admins`, trigger `touch_updated_at` |
| `20261022000002_rls.sql` | `private.is_admin()`, RLS e políticas de leitura pública / escrita admin |
| `20261022000003_seed.sql` | Textos atuais do site nos 3 idiomas |
| `20261022000004_fabrication.sql` | `fab_services`, `fab_materials`, `fab_settings`, `fab_requests`, `fab_request_events`, enums `fab_tier`/`fab_status`, bucket privado `fab-files` (50 MB) |
| `20261030000005_fab_default_payment_url.sql` | Link de pagamento HelloAsso padrão |
| `20261124000006_fab_profiles_conseil.sql` | Perfil do solicitante e enquadramento do projeto, serviço "conseil" |
| `20261206000007_rgpd_retention_rights_audit.sql` | `closed_at`/`file_purged_at`/`anonymized_at`, trigger de fechamento, `admin_access_log`, `is_admin()` exige `aal2`, políticas de exclusão, `purge_expired_personal_data()` |

### 6.2 Modelo

```
intentions   news   projects   partners          (conteúdo, textos em jsonb {fr,en,pt})
contact_messages                                 (dados pessoais: nome, e-mail, mensagem)
admins ──▶ auth.users                            (quem é admin; apagar o usuário apaga a linha)
admin_access_log                                 (auditoria: quem viu/exportou/apagou o quê)

fab_services 1──n fab_materials
fab_settings (linha única: taxa fixa, descontos por faixa, validade do orçamento)
fab_requests n──1 fab_services, n──1 fab_materials
fab_requests 1──n fab_request_events (linha do tempo; public=false = nota interna)
storage.objects (bucket fab-files, caminho <request_id>/<arquivo>)
```

**`fab_requests`** — colunas importantes: `reference` (`FAB-AAAA-NNNN`), `tracking_token` (48 hex, segredo do link de acompanhamento), `tier` (calculado no servidor), `profile`/`project_frame`, dados do arquivo e da análise 3D (`bbox`, `volume_cm3`, `triangles`, `watertight`), `estimate_eur`, `quote` (jsonb), `payment_url`, `staff_notes`, `status`, `closed_at`, `file_purged_at`, `anonymized_at`.

### 6.3 Segurança na base

- **RLS em todas as tabelas.** Leitura pública só do conteúdo publicado e do catálogo.
- `private.is_admin()` (security definer): `auth.uid()` em `public.admins` **e** sessão `aal2` (MFA). Sem MFA, mesmo um admin não vê nada, inclusive acessando o PostgREST diretamente.
- `admin_access_log`: admin só insere como ele mesmo; ninguém atualiza nem apaga (exceto a purga anual).
- `purge_expired_personal_data()`: executável só por `service_role`.

### 6.4 Prazos de conservação (RGPD)

| Dado | Prazo | Onde |
|---|---|---|
| Mensagens de contato | 3 anos após o recebimento | SQL |
| Arquivos de fabricação | 6 meses após o fechamento | `retention.js` (Storage) |
| Link de acompanhamento | Desativado 6 meses após o fechamento | `public.js` (`TRACKING_DAYS_AFTER_CLOSURE`) |
| Pedido abandonado | Tratado como fechado após 1 ano sem atividade | SQL |
| Pedido fechado | Anonimizado 3 anos após o fechamento | SQL |
| Log de auditoria | 1 ano | SQL |
| Backups | 14 dias | restic |

**Se mudar um prazo**, mude também `frontend/src/legal/content.js` (política de confidentialité) e `docs/rgpd/registre-des-traitements.md`.

---

## 7. Fluxos principais

### 7.1 Mensagem de contato

```
Join.jsx ─(captcha resolvido no navegador)─▶ POST /api/contact  [x-altcha]
gateway: rate limit → requireCaptcha → proxy
contact: zod + nome + honeypot → teto diário → insert contact_messages → email /send (assíncrono)
◀── 201 {id, created_at}
```

### 7.2 Pedido de fabricação

1. `Fabrication.jsx` carrega `GET /api/fabrication/catalog`.
2. O arquivo STL/OBJ/3MF é analisado **no navegador** (`analyzeMesh.js`, three.js): dimensões, volume, triângulos, malha fechada. A estimativa ao vivo usa `frontend/src/fabrication/pricing.js` (espelho).
3. Envio multipart: campo `data` (JSON) + `file`, com captcha.
4. O serviço:
   - grava o arquivo temporário em disco (`multer`, `os.tmpdir()/fabrics-uploads`, apagado no fim da resposta);
   - valida o JSON, aplica o teto `FAB_DAILY_LIMIT`, verifica coerência perfil/enquadramento;
   - calcula a faixa (`tierFor`), confere serviço, material e extensão aceitos;
   - envia ao Storage **sempre como `application/octet-stream`** (anti-XSS);
   - recalcula a estimativa no servidor, insere `fab_requests` e o evento `submitted`;
   - envia e-mails ao cliente e à equipe;
   - responde `{reference, token, estimate}`.
5. O cliente acompanha em `/:lang/fabrication/suivi/:token`.

### 7.3 Ciclo de status

Fluxo habitual (o serviço não impõe a ordem: a equipe pode passar de qualquer status a qualquer outro).

```
submitted ─▶ in_review ─▶ needs_info ─▶ in_review …
                      └─▶ quoted ─▶ paid ─▶ in_production ─▶ ready ─▶ delivered
qualquer ─▶ rejected
```

- `POST /requests/:id/quote` grava as linhas, calcula `quoteTotals`, passa para `quoted` e envia o e-mail com o orçamento.
- `POST /requests/:id/status`: `needs_info` e `rejected` exigem mensagem; `needs_info`, `rejected` e `ready` avisam o cliente por e-mail.
- `delivered`/`rejected` preenchem `closed_at` (trigger); reabrir zera.
- O pagamento é manual: a equipe cola o link HelloAsso e marca `paid`.

### 7.4 Login admin com MFA

```
/admin → login e-mail/senha (supabase-js, sessão aal1)
       → GET /api/auth/me → {isAdmin, mfa:false}
       → componente Mfa: primeiro acesso = cadastro TOTP (QR code); depois = desafio
       → sessão aal2 → me.mfa = true → back office
```

Perdeu o celular? Ver [SECURITE-EXPLOITATION.md §1](../SECURITE-EXPLOITATION.md).

### 7.5 Direitos RGPD

Aba `/admin/rgpd` (`PrivacyAdmin.jsx`): busca por e-mail, exporta JSON, apaga tudo (o admin precisa redigitar o e-mail). Cada ação vai para `admin_access_log`. Procedimento escrito: [rgpd/procedure-droits-des-personnes.md](../rgpd/procedure-droits-des-personnes.md).

### 7.6 Purga diária

`startRetentionJob()` no serviço fabrication (ligado em produção, ou com `RETENTION_JOB=on`): 5 min após o início e depois a cada 24 h. Manual: `npm run purge -w services/fabrication`.

---

## 8. Front-end

- **Rotas por idioma**: `/:lang/...` com `fr`, `en`, `pt`. `/` redireciona conforme `localStorage.lang` ou o idioma do navegador. Páginas: `''` (Home), `services`, `actualites[/:slug]`, `projets/cshell`, `rejoindre`, `fabrication`, `fabrication/suivi/:token`, `mentions-legales`, `confidentialite`.
- **Admin** em `/admin/*` (carregado sob demanda): `news`, `messages`, `fabrication`, `fabrication/:id`, `rgpd`.
- **Textos de interface** em `i18n/*.json`; **conteúdo** vem da API já traduzido; **textos legais** em `legal/content.js`.
- **API**: tudo passa por `api/client.js` (`request()` trata JSON/FormData, token e cabeçalho `x-altcha`).
- **Captcha** (`components/Captcha.jsx`): consulta `/api/captcha`; se ativo, carrega o widget ALTCHA e o worker PBKDF2 por import do Vite (`?worker`) — compatível com a CSP `worker-src 'self'`.
- **Fontes** auto-hospedadas (sem Google Fonts). **CSP** sem `unsafe-inline` em script: não adicionar scripts inline nem CDNs.
- **Estilo**: `tokens.css` (variáveis, tema claro/escuro), `global.css`, `fabrication.css`. Design descrito em [DESIGN.md](../../DESIGN.md).

---

## 9. Configuração (variáveis de ambiente)

Arquivo único `.env` na raiz (modelo: `.env.example`). Em produção: `.env.production` (local, nunca commitado) vira `.env` no servidor; segredos do Supabase em `.env.supabase`.

| Variável | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Acesso ao Supabase pelos serviços |
| `SUPABASE_PUBLIC_URL` | URL pública para links assinados (self-hosted) |
| `*_PORT`, `*_SERVICE_URL` | Portas e endereços internos |
| `PUBLIC_SITE_URL`, `CORS_ORIGINS` | Links nos e-mails, origens permitidas |
| `INTERNAL_TOKEN` | Segredo serviço→email (≥ 32 caracteres em produção) |
| `LISTEN_HOST`, `GATEWAY_LISTEN_HOST` | Interface de escuta |
| `ALTCHA_HMAC_KEY` | Chave do captcha (vazia = desligado) |
| `CONTACT_DAILY_LIMIT`, `FAB_DAILY_LIMIT` | Tetos globais por 24 h |
| `RETENTION_JOB` | `on`/`off` para a purga (padrão: só em produção) |
| `SMTP_*`, `MAIL_FROM`, `MAIL_TO`, `IMAP_*` | E-mail |
| `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Front (públicas, embutidas no build) |

> Tudo que começa com `VITE_` vai parar no JavaScript público. Nunca coloque segredo ali.

---

## 10. Desenvolvimento e testes

```bash
npm install
cp .env.example .env        # preencher
npm run dev                 # 5 serviços + Vite
npm test                    # testes unitários (preço, segurança, captcha)
npm run build               # build do front
bash scripts/test.sh        # unitários + build + smoke tests contra a pilha rodando
bash scripts/test.sh --write  # também cria mensagem/pedido "Smoke Test"
npm audit --omit=dev        # deve dar 0 vulnerabilidades
```

**Testar contra uma base local** (recomendado para mudanças de schema): `npx supabase start` numa pasta de teste com as migrations copiadas, apontar `SUPABASE_URL`/chaves para `http://127.0.0.1:54321`, ativar TOTP no `config` do CLI. Nunca aplique migrations de teste no projeto de nuvem.

---

## 11. Deploy e operação

Tudo pelo `scripts/deploy.sh` (configuração em `deploy/deploy.env`):

| Comando | Efeito |
|---|---|
| `setup` | Instala Docker, rotação de logs, prepara a pasta |
| `supabase [update]` | Instala/atualiza a pilha Supabase self-hosted |
| `migrate` | Aplica `supabase/migrations` por túnel SSH |
| `admin EMAIL` | Cria ou promove um admin |
| `backup` | Instala os backups restic diários (cifrados, fora do servidor) |
| *(sem argumento)* | Build do front, envio, `docker compose up`, checagem de saúde |
| `status`, `logs [svc]`, `down`, `ssh` | Operação |

Ordem num servidor novo: `setup` → `supabase` → `migrate` → `admin` → deploy → `backup`. Detalhes em [DEPLOIEMENT.md](../../DEPLOIEMENT.md) e [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md).

---

## 12. Receitas de manutenção

### Adicionar uma rota pública
1. Rota no serviço certo (validação com `validate(schema)`, erros com `HttpError`).
2. Se precisar de proteção extra (captcha, limite), declare-a no gateway **antes** do proxy genérico.
3. Função em `frontend/src/api/client.js`.
4. Teste (unitário ou em `scripts/test.sh`).

### Adicionar uma rota admin
1. Em `admin.js` do serviço; use `req.db` (age como o admin, RLS ativa).
2. Se ler ou apagar dados pessoais: `logAccess(req.db, req.actor, 'acao', id)` — e adicione a ação ao `check` de `admin_access_log` **por migration**.
3. Se a RLS não permitir a operação, crie a política por migration (nunca troque para `supabaseService()` para "contornar").

### Mudar o schema
1. Nova migration `supabase/migrations/AAAAMMDDhhmmss_descricao.sql` (nunca editar uma já aplicada).
2. `enable row level security` + políticas em toda tabela nova.
3. Testar na base local; aplicar com `deploy.sh migrate`.
4. Se for dado pessoal: prazo de conservação, exportação/apagamento RGPD, registro de tratamentos, política de confidentialité.

### Adicionar um idioma
`LOCALES` em `packages/shared`, `i18n/<código>.json` e registro em `i18n/index.js`, chave nas colunas jsonb do seed (nova migration), textos em `legal/content.js` e `notify.js`, rota no `App.jsx` (gerada a partir de `LANGUAGES`).

### Mudar preços, materiais, descontos
Dados: tabelas `fab_materials` e `fab_settings` (por migration ou pelo Studio do Supabase, se a equipe aceitar mudanças fora do versionamento para dados). Regras: `services/fabrication/src/pricing.js` **e** o espelho `frontend/src/fabrication/pricing.js`; rode `npm test`.

### Adicionar um status de pedido
Enum `fab_status` (migration `alter type … add value`), `STATUSES` e `CLIENT_EMAIL` em `admin.js`, textos em `notify.js` (3 idiomas), etapas e rótulos no front (`FabricationTrack.jsx`, admin, `i18n`). Se for um estado final, inclua-o no trigger `fab_requests_track_closure`.

### Adicionar um microserviço
Pasta `services/<nome>` com `package.json` (dependência `@fabrics/shared`) e `src/server.js` usando `createService`; entrada no `docker-compose.yml` (anchor `x-service`), rede do Supabase no `docker-compose.prod.yml` se precisar; proxy no gateway; script `dev` no `package.json` raiz; checagem em `/api/health`.

### Trocar o provedor de e-mail
Só variáveis `SMTP_*` no `.env.production` e `deploy.sh`. Atualizar a lista de subcontratantes ([rgpd/sous-traitants.md](../rgpd/sous-traitants.md)).

---

## 13. Decisões de arquitetura

| Decisão | Por quê | Custo |
|---|---|---|
| Microserviços HTTP em vez de um monólito | Divisão clara entre equipes de alunos; o e-mail isolado protege as credenciais SMTP | Mais processos; a lógica comum vai para `packages/shared` |
| Gateway único | Um só lugar para CORS, limites, auth, captcha | Ponto único de falha (aceitável no porte atual) |
| Supabase (Auth + Postgres + Storage) | Login, RLS e arquivos prontos; self-hosted em produção (dados na UE, sob controle da associação) | Pilha pesada para manter; atualizar 2×/ano |
| RLS como barreira final | Um bug no serviço não vaza dados de admin | Políticas a manter em toda tabela nova |
| MFA obrigatório verificado na base | Senha vazada não basta | Procedimento de reset para celular perdido |
| Captcha ALTCHA self-hosted | Sem cookies nem terceiros (RGPD), compatível com a CSP | Proteção mais fraca que reCAPTCHA contra robôs dedicados |
| Análise 3D no navegador | Sem carga no servidor; estimativa instantânea | O servidor confia no volume enviado pelo cliente para a *estimativa* (o orçamento final é manual) |
| Arquivos sempre `octet-stream` + download forçado | Impede XSS por SVG/HTML enviado | O admin não pré-visualiza SVG no navegador |
| JavaScript sem TypeScript | Curva de aprendizado para quem entra | Menos garantias; compensar com zod e testes |

---

## 14. Dívida técnica e evoluções previstas

- **Papéis Postgres por serviço** (hoje todos usam `service_role`).
- **Antivírus** (ClamAV) nos arquivos enviados.
- **Confirmação de e-mail** (double opt-in) dos solicitantes.
- **Anti-replay do captcha em memória**: se um dia houver mais de uma instância do gateway, mover para a base ou Redis.
- **Rate limit em memória**: mesmo problema com várias instâncias.
- **Testes de integração** automatizados contra uma base local (hoje: smoke tests + roteiro manual).
- **Branch `main`**: site antigo (Express + SQLite), não auditado — não implantar.
- Chunk grande do front (three.js): dividir com `manualChunks` se o tempo de carga incomodar.

---

## 15. Diagnóstico rápido

| Sintoma | Onde olhar |
|---|---|
| `/api/health` 503 | Qual serviço está `down`: `deploy.sh logs <svc>` |
| Admin vê tela de MFA em loop | Fator TOTP não verificado; checar `auth.mfa_factors`; relógio do celular |
| Admin logado mas lista vazia | Sessão sem `aal2` ou usuário fora de `public.admins` (RLS devolve vazio, não erro) |
| `Captcha required` | Front sem widget (`ALTCHA_HMAC_KEY` divergente, CSP bloqueando o worker) |
| Upload termina em 504 / "Unexpected end of form" | Proxy reescrevendo o corpo multipart (ver comentário em `gateway/src/server.js`) |
| Link de download não abre | `SUPABASE_PUBLIC_URL` errado ou rota `/storage/v1/object/sign/*` no Caddy |
| E-mails não chegam | Log do `email` (sem `SMTP_HOST` só imprime); `INTERNAL_TOKEN` igual em todos os serviços |
| 429 nos formulários | Limites por IP (produção) ou tetos diários `*_DAILY_LIMIT` |
| Link de acompanhamento 404 | Pedido fechado há mais de 6 meses ou anonimizado (comportamento esperado) |

---

## 16. Glossário

| Termo | Significado |
|---|---|
| **aal1 / aal2** | Nível de autenticação Supabase: só senha / senha + MFA |
| **RLS** | Row Level Security: políticas do Postgres por linha |
| **service_role** | Chave do Supabase que ignora a RLS (só no servidor) |
| **Tier** | Faixa tarifária: `etudiant`, `association`, `externe` |
| **Cotisant** | Aluno que pagou a cotização da associação |
| **Tracking token** | Segredo do link de acompanhamento do pedido |
| **Honeypot** | Campo invisível; se vier preenchido, é robô |
| **ALTCHA** | Captcha por prova de trabalho, sem cookie |
| **Kong** | Gateway de API da pilha Supabase (`supabase-api:8000`) |
| **restic** | Ferramenta de backup cifrado e deduplicado |
