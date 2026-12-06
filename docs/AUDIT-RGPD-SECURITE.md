# Auditoria RGPD e Segurança — FabriCS 2.0

**Escopo:** branch `deployServer` (commit `e1a6a6b`): `services/*`, `packages/shared`, `frontend/`, `supabase/migrations/*`, `deploy/*`, `scripts/deploy.sh`, `DEPLOIEMENT.md`. As outras branches foram varridas só em busca de segredos commitados.
**Data:** 04/12/2026
**Método:** revisão estática do código e da configuração, `npm audit --omit=dev`, varredura do histórico git em busca de segredos e dados pessoais. Nada foi testado contra um servidor em produção.

---

## 1. Resumo executivo

A base técnica é boa para um projeto estudantil: RLS ativado em todas as tabelas, bucket de arquivos privado com links assinados de 10 min, chave `service_role` só no back-end, validação com zod, rate limit, inscrição pública no Auth desativada, PostgreSQL ouvindo só em `127.0.0.1` e segredos gerados aleatoriamente com `chmod 600`. Não há nenhum segredo real commitado em nenhuma branch.

**No RGPD, o site ainda não está em conformidade.** As falhas são principalmente de **documentação e processo**, não de código:

| # | Falha | Gravidade |
|---|---|---|
| R1 | Nenhuma política de privacidade nem aviso art. 13 nos dois formulários; nenhum aviso de *mentions légales* (LCEN) | **Alta** |
| R2 | Nenhum prazo de conservação: mensagens, pedidos e arquivos 3D ficam guardados para sempre | **Alta** |
| R3 | Nenhum mecanismo para exercer os direitos (acesso, apagamento, retificação); `contact_messages` nem pode ser apagada pela aplicação | **Alta** |
| R4 | Base legal errada no formulário de fabricação (consentimento obrigatório e agrupado) | Média |
| R5 | Google Fonts carregado dos servidores do Google (IP transferido aos EUA) | Média |
| R6 | Sem registro de atividades de tratamento (art. 30), sem lista de subcontratantes, sem procedimento de violação de dados (art. 33) | Média |

**Em segurança, há um risco alto a corrigir antes da produção:**

| # | Falha | Gravidade |
|---|---|---|
| S1 | XSS armazenado: arquivo enviado pelo público é servido no **mesmo domínio** do site, com o Content-Type escolhido pelo atacante, e a sessão do admin fica em `localStorage` sem CSP. Resultado possível: tomada da conta admin e vazamento de todos os dados pessoais | **Alta** |
| S2 | 6 dependências com vulnerabilidade alta, entre elas `http-proxy-middleware` (request smuggling justamente com `fixRequestBody`, que o gateway usa) e `nodemailer` | **Alta** |
| S3 | Contas admin sem MFA, senha mínima de 8 caracteres | Média |
| S4 | Formulário público envia e-mail para qualquer endereço com texto controlado pelo atacante (spam/phishing com o domínio de vocês) e aceita 50 MB em memória por pedido | Média |
| S5 | Backups não criptografados, no mesmo servidor, cópia externa só manual | Média |
| S6 | Sem CSP nem proteção contra clickjacking no front-end | Média |
| S7 | Serviço de e-mail aceita chamadas sem token se `INTERNAL_TOKEN` estiver vazio | Baixa (o deploy exige a variável) |

O plano de correção priorizado está na **seção 5**.

---

## 2. Mapa dos dados pessoais

| Tratamento | Dados | Onde | Quem acessa | Prazo atual |
|---|---|---|---|---|
| Formulário "Rejoindre" (contato) | nome, e-mail, intenção, mensagem livre, idioma | `public.contact_messages` + e-mail enviado à caixa `MAIL_TO` | admins | **indefinido** |
| Pedido de fabricação | nome, e-mail, telefone, organização, perfil (estudante membro/não membro, pessoal interno, empresa…), quadro do projeto, nome da associação, notas livres, arquivo de projeto, prazo, orçamento | `public.fab_requests`, bucket `fab-files`, e-mail à equipe e ao requerente | admins; o requerente via token de acompanhamento | **indefinido** |
| Histórico do pedido | mensagens trocadas, e-mail do admin que agiu (`actor`) | `public.fab_request_events` | admins; eventos `public` visíveis ao requerente | **indefinido** |
| Contas admin | e-mail, hash da senha, logs do GoTrue | `auth.users` (Supabase) | superusuário do banco | indefinido |
| Pagamento | (não armazenado) redirecionamento para o HelloAsso | HelloAsso | HelloAsso (responsável autônomo) | — |
| Preferência de idioma | `lang` | `localStorage` do navegador | — | — |
| Logs técnicos | IP (rate limit, Caddy, GoTrue), erros | memória / logs do Docker | quem tem acesso ao servidor | rotação do Docker (não configurada) |
| Backups | cópia integral do banco + arquivos | `/var/backups/fabrics` (mesmo servidor) | root | 14 dias ✅ |

Observações:

- Os arquivos 3D/CAD podem conter **propriedade intelectual** de empresas e laboratórios (perfil `entreprise_collectivite`). Não é dado pessoal, mas pede a mesma proteção e um prazo de apagamento.
- O campo `notes` e a mensagem do contato são texto livre: qualquer coisa pode chegar ali, inclusive dados sensíveis. O aviso de privacidade deve dizer para não informar dados sensíveis.
- Não há cookies de rastreamento nem analytics. `lang` (preferência) e a sessão Supabase do admin são estritamente necessários e **isentos de banner de consentimento** (CNIL, recomendação "cookies" de 2020). ✅

---

## 3. Conformidade RGPD

### R1 — Informação das pessoas (art. 12–14) e *mentions légales* — **Alta**

- `frontend/src/pages/Join.jsx` (formulário de contato): **nenhum** texto informativo.
- `frontend/src/pages/Fabrication.jsx:692-697`: duas caixas de seleção, sem link para política nem indicação de responsável, finalidade, prazo, destinatários ou direitos.
- `frontend/src/components/Footer.jsx`: sem link "Mentions légales" nem "Politique de confidentialité".

**O que fazer:**
1. Criar a página `/{lang}/confidentialite` (FR obrigatório; EN/PT recomendados) com: identidade do responsável (a associação FabriCS Metz: nome, RNA/SIRET, sede, contato), contato para assuntos de privacidade, finalidades e base legal de cada tratamento (tabela da seção 2), destinatários e subcontratantes (hospedagem, SMTP, HelloAsso), prazos, direitos (acesso, retificação, apagamento, oposição, limitação, portabilidade), direito de reclamar à **CNIL**, transferências para fora da UE (nenhuma, depois de R5).
2. Criar a página `/{lang}/mentions-legales` (art. 6-III da LCEN): editor, diretor de publicação, hospedagem (nome, endereço, telefone).
3. Colocar uma informação curta abaixo de cada formulário, por exemplo: *« Vos données sont traitées par l'association FabriCS pour répondre à votre demande et conservées 3 ans. Vous pouvez exercer vos droits à [contact]. En savoir plus »*.
4. Colocar os dois links no rodapé.

### R2 — Limitação da conservação (art. 5.1.e) — **Alta**

Nenhuma tabela tem prazo e nenhum job apaga nada. Os tokens de acompanhamento nunca expiram.

**Prazos propostos** (alinhados às referências da CNIL para gestão de clientes e prospects):

| Dado | Prazo ativo | Depois |
|---|---|---|
| `contact_messages` | 3 anos após o último contato | apagar |
| `fab_requests` (dados de identificação) | 3 anos após o status `delivered`/`rejected` | anonimizar (nome, e-mail, telefone, organização, notas → null) e manter as estatísticas |
| Arquivos no bucket `fab-files` | 6 meses após `delivered`/`rejected` | apagar do Storage |
| Token de acompanhamento | 6 meses após o encerramento | invalidar |
| Documentos contábeis (se a associação emitir faturas) | 10 anos (art. L123-22 do Code de commerce) | — o pagamento fica no HelloAsso |
| Backups | 14 dias ✅ | — |

**Implementação:** uma migration com a função `private.purge_expired()` e um agendamento (extensão `pg_cron`, ou cron no servidor chamando `psql`). O Storage tem de ser limpo pela API (`storage.from('fab-files').remove()`), não com `DELETE` em `storage.objects`: o correto é um pequeno script no serviço `fabrication` executado pelo cron. Seguir a regra do `CLAUDE.md`: tudo por migration versionada.

### R3 — Direitos das pessoas (art. 15–21) — **Alta**

- `contact_messages`: as políticas RLS só permitem `select` e `update`. **Não existe política de `delete`**, e a API admin (`services/content/src/admin.js`) não tem rota de apagamento. Hoje um pedido de apagamento só pode ser atendido com SQL manual como superusuário.
- `fab_requests`: a RLS permite `all` aos admins, mas não há rota nem botão de apagamento; os arquivos também não são apagados.
- Não há endereço dedicado para esses pedidos.

**O que fazer:**
1. Migration: `create policy "admins delete messages" on public.contact_messages for delete to authenticated using ((select private.is_admin()));`
2. Rotas admin `DELETE /api/admin/messages/:id` e `DELETE /api/admin/fabrication/requests/:id` (esta apaga também o arquivo do bucket e os eventos, que já estão em `on delete cascade`).
3. Uma rota de exportação ("acesso"/"portabilidade"): `GET /api/admin/data-subject?email=` devolvendo em JSON tudo o que se refere a um e-mail.
4. Um procedimento escrito: prazo de resposta de **1 mês** (art. 12.3), verificação de identidade proporcional (resposta enviada para o mesmo e-mail), registro do pedido.

### R4 — Base legal do formulário de fabricação (art. 6 e 7) — Média

A caixa `consentData` (*« J'accepte le stockage de mon fichier et de mes données pour le traitement de la demande »*) é **obrigatória** para enviar o formulário. Um consentimento que condiciona o serviço não é "livre" (art. 7.4, considerando 43). E ele não é necessário: guardar o arquivo e o e-mail para fazer o orçamento e a peça é uma **execução de medidas pré-contratuais** (art. 6.1.b).

**O que fazer:** declarar a base 6.1.b na política de privacidade; trocar a caixa por um texto informativo, ou manter a caixa como "li a política de privacidade" (`consent_at` passa a ser prova de informação, não de consentimento). Para o contato, a base é o **interesse legítimo** (6.1.f) em responder a quem escreve.

### R5 — Google Fonts (transferência para fora da UE) — Média

`frontend/index.html` carrega `fonts.googleapis.com` / `fonts.gstatic.com`: cada visita envia o IP do visitante ao Google, sem base legal. Isso já foi sancionado (LG München, 20/01/2022) e a CNIL tem orientação no mesmo sentido.

**O que fazer:** auto-hospedar as fontes (`@fontsource/*` via npm, ou os arquivos `.woff2` em `frontend/public/fonts`). Isso também elimina uma dependência de terceiros no CSP (S6).

### R6 — Documentação obrigatória (art. 28, 30, 33) — Média

1. **Registro de atividades de tratamento (art. 30).** Obrigatório mesmo para associações pequenas quando o tratamento não é ocasional (é o caso). O modelo simplificado da CNIL basta; a tabela da seção 2 é o ponto de partida.
2. **Subcontratantes (art. 28).** Listar e guardar o contrato/DPA de cada um: hospedagem do servidor, provedor SMTP, e, se o projeto cloud `ircemdwccpjfrpyikwds.supabase.co` (que aparece em `.env.example`) ainda receber dados reais, a Supabase Inc. (confirmar a **região UE** e aceitar o DPA, ou desativar esse projeto). O HelloAsso é responsável autônomo pelo pagamento.
3. **Violação de dados (art. 33–34).** Escrever um procedimento: quem decide, notificação à CNIL em **72 h**, registro interno de incidentes, mesmo os não notificados.
4. **Responsável e referente.** Deixar claro que o responsável pelo tratamento é a associação, não a CentraleSupélec, e nomear uma pessoa de referência para RGPD (um DPO não é obrigatório aqui). Se a escola fornecer dados (listas de membros/cotizantes), formalizar isso numa convenção.
5. **Rotatividade da equipe (específico de associação estudantil).** Revisar a lista `public.admins` a cada troca de diretoria e apagar as contas de quem saiu.

### Pontos positivos

- Minimização razoável: telefone e organização opcionais, campos condicionais apagados no servidor (`public.js`: `profile_other`, `frame_other`… só são gravados quando se aplicam).
- O tier de preço é calculado no servidor, e não aceito do cliente.
- A página de acompanhamento expõe o mínimo e usa `Cache-Control: no-store`.
- Sem rastreadores; nenhum banner de cookies é necessário.
- Backups com rotação de 14 dias e teste de restauração documentado.

---

## 4. Segurança (art. 32 e boas práticas)

### S1 — XSS armazenado pelos arquivos enviados → tomada da conta admin — **Alta**

**Cadeia:**
1. `services/fabrication/src/public.js` grava o arquivo com `contentType: file.mimetype`, que é **declarado pelo cliente**. Só a extensão é verificada. Um atacante pode enviar `peca.svg` (aceito por `laser` e `conseil`) com `<script>`, ou `x.pdf` com `Content-Type: text/html`.
2. `deploy/Caddyfile` expõe `/storage/v1/object/sign/*` **no mesmo domínio** do site.
3. O link assinado entregue ao admin (`admin.js`, `createSignedUrl(path, 600)`) não força download.
4. O supabase-js guarda a sessão do admin em `localStorage`, e não há `Content-Security-Policy`.

Se um admin abrir o link numa aba (clique do meio, "abrir em nova aba", colar o link), o script roda na origem do site, lê o token da sessão e pode chamar `/api/admin/*`: **todos os dados pessoais e arquivos ficam expostos**. O botão atual tem o atributo `download`, o que reduz a probabilidade, mas não a elimina. *Validar em staging*: enviar um SVG inofensivo (`<svg onload="alert(document.domain)">`) e abri-lo pelo link do admin.

**Correção (em camadas):**
```js
// public.js — nunca confiar no mimetype do cliente
.upload(filePath, file.buffer, { contentType: 'application/octet-stream', upsert: false })
// admin.js — Content-Disposition: attachment
.createSignedUrl(request.file_path, 600, { download: request.file_name })
```
- No Caddyfile, para `/storage/v1/object/sign/*`: `header Content-Security-Policy "sandbox; default-src 'none'"` e `header Content-Disposition attachment`.
- Idealmente, servir o Storage num **subdomínio separado** (`files.fabrics…`), assim o arquivo nunca roda na origem do site.
- CSP global (S6).

### S2 — Dependências vulneráveis — **Alta**

`npm audit --omit=dev`: **6 altas, 1 moderada**.

| Pacote | Por que importa aqui |
|---|---|
| `http-proxy-middleware` | *"smuggles a second request when fixRequestBody runs before body arrival"*: é exatamente o padrão do `services/gateway/src/server.js`. Risco de passar pelo `requireAdmin` |
| `nodemailer` | injeção de comando SMTP e envio a domínio errado |
| `follow-redirects`, `zod`, `react-router(-dom)`, `i18next` | DoS / prototype pollution |

**Correção:** `npm audit fix` (ou atualizar as versões à mão), rodar `scripts/test.sh`, e ativar o **Dependabot** no GitHub (ou rodar `npm audit` no CI).

### S3 — Autenticação admin — Média

- Senha mínima de 8 caracteres (`scripts/deploy.sh:328`), sem MFA. Um admin comprometido dá acesso a tudo.
- **Correção:** ativar TOTP no GoTrue (`GOTRUE_MFA_TOTP_ENROLL_ENABLED=true`, `GOTRUE_MFA_TOTP_VERIFY_ENABLED=true`), exigir o nível AAL2 em `private.is_admin()` (`and (auth.jwt()->>'aal') = 'aal2'`) por migration, adicionar a tela de cadastro de MFA no `AdminApp.jsx`, e subir o mínimo para 12 caracteres (`GOTRUE_PASSWORD_MIN_LENGTH=12`).

### S4 — Abuso dos formulários públicos — Média

- `POST /api/fabrication/requests` envia um e-mail **para o endereço digitado**, começando por *« Bonjour {name} »*, sendo que `name` tem até 120 caracteres livres (pode ser uma URL de phishing). O limite é de 10/h por IP, e com várias IPs isso vira um canal de spam com o domínio de vocês (e prejudica a reputação SMTP/SPF).
- `multer.memoryStorage()` com 50 MB: 10 envios simultâneos chegam a 500 MB de RAM; 10 arquivos/h/IP enchem o disco.
- O formulário de fabricação não tem honeypot (o de contato tem).

**Correção:** honeypot e captcha respeitoso da privacidade (Cloudflare Turnstile, ou um *proof-of-work* como ALTCHA, auto-hospedável e sem cookies); confirmação dupla do e-mail antes de enviar mensagens ou guardar o arquivo; limite global de uploads por dia; `multer.diskStorage` em diretório temporário; validar o nome (`/^[\p{L}\p{M}' .-]+$/u`); antivírus (ClamAV) nos arquivos antes de um admin abri-los no SolidWorks/KiCad.

### S5 — Backups — Média

`DEPLOIEMENT.md` (etapa 12): dump em texto puro e tar em `/var/backups/fabrics`, no mesmo disco; a cópia externa é apenas uma recomendação.

**Correção:** `restic` (ou `borg`) com criptografia para um destino externo **na UE** (ex.: Scaleway/OVH Object Storage), chave guardada fora do servidor, teste de restauração trimestral registrado.

### S6 — Cabeçalhos HTTP do front-end — Média

O `helmet()` só protege as respostas de `/api`. O HTML servido pelo Caddy não tem `Content-Security-Policy`, `frame-ancestors`/`X-Frame-Options` (o `/admin` pode ser embutido num iframe: clickjacking) nem `Permissions-Policy`. O HSTS não tem `includeSubDomains`.

**Correção (Caddyfile, bloco `header`):**
```
Content-Security-Policy "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
X-Frame-Options DENY
Permissions-Policy "camera=(), microphone=(), geolocation=()"
Strict-Transport-Security "max-age=31536000; includeSubDomains"
```
(Testar com o visualizador 3D: o three.js pode precisar de `blob:` em `connect-src`.)

### S7 — Serviço de e-mail interno — Baixa

`services/email/src/server.js`: `req.headers['x-internal-token'] !== process.env.INTERNAL_TOKEN`. Se a variável estiver ausente, uma chamada sem cabeçalho passa (`undefined !== undefined` é falso). O serviço aceita qualquer `to`: é um relay aberto para quem alcançar a porta 4003. Em produção ele só fica na rede Docker interna e o `deploy.sh` exige a variável, mas em desenvolvimento os serviços escutam em `0.0.0.0` (rede local, wifi da escola).

**Correção:** recusar a inicialização se `INTERNAL_TOKEN` tiver menos de 32 caracteres; comparar com `crypto.timingSafeEqual`; em desenvolvimento, `app.listen(port, '127.0.0.1')`.

### Outros pontos (baixa gravidade)

| # | Ponto | Correção |
|---|---|---|
| S8 | `data/app.db*` (SQLite do site antigo, com as tabelas `staff.password_hash` e `sessions`) está versionado. Verifiquei os dois commits: **está vazio**, nenhum e-mail nem hash | `git rm --cached data/app.db*` e adicionar `data/*.db*` ao `.gitignore` |
| S9 | Todos os serviços usam a chave `service_role` (ignora a RLS); comprometer um único serviço dá acesso ao banco inteiro | A prazo, um papel Postgres dedicado por serviço, com `grant` mínimo |
| S10 | Chaves JWT válidas por 10 anos (`deploy.sh:172`), sem procedimento de rotação | Documentar a rotação de `JWT_SECRET` (regenera anon/service) em caso de incidente |
| S11 | Servidor: `DEPLOY_USER=root` por padrão, nada sobre o endurecimento do SSH | Usuário não-root com sudo, `PasswordAuthentication no`, `PermitRootLogin no`, `fail2ban`, `unattended-upgrades` |
| S12 | Sem auditoria de **leitura** (quem consultou qual pedido); as escritas já são registradas em `fab_request_events.actor` ✅ | Registrar `GET /admin/requests/:id` (admin, id, data) numa tabela de auditoria com prazo de 1 ano |
| S13 | `create_admin` interpola `$email` no SQL (`deploy.sh:339`) | Uso apenas pelo operador; validar o formato do e-mail antes |
| S14 | Logs do Docker sem rotação (podem conter IPs e erros com dados) | `logging: { driver: local, options: { max-size: 10m, max-file: "3" } }` no compose |
| S15 | A branch `main` ainda contém o site antigo (Express + SQLite, sessão/CSRF). Ela não foi auditada aqui | Se ainda estiver em produção, auditar ou desativar |

### Pontos positivos em segurança

- RLS em **todas** as tabelas; `private.is_admin()` com `security definer` e `search_path = ''`, fora do schema exposto.
- O gateway valida o JWT **e** os serviços consultam o banco como o usuário (dupla barreira).
- O cabeçalho `x-admin-email` é removido antes de ser definido (não dá para falsificar o ator).
- Filtro PostgREST do campo de busca do admin limpo (`[%,()]`), o que evita injeção de filtro.
- Token de acompanhamento de 192 bits, verificado por regex; nome de arquivo sanitizado e caminho prefixado por UUID (sem *path traversal*).
- Bucket privado, links assinados de 10 min, limite de 50 MB.
- `DISABLE_SIGNUP=true`, anônimo e telefone desativados no GoTrue.
- Postgres e Kong só em `127.0.0.1`; o Studio só é acessível por túnel SSH; contêineres rodam como `node` (não-root).
- Segredos gerados com `crypto.randomBytes`, `.env*` no `.gitignore` e no `.dockerignore`; nenhum segredo real no histórico de nenhuma branch.

---

## 5. Plano de ação priorizado

### Antes de colocar em produção (bloqueante)
> **Status (06/12/2026):** itens 1 a 5 implementados; Caddyfile validado com a imagem `caddy:2.8`. Falta preencher os campos `[À COMPLÉTER]` em `frontend/src/legal/content.js`.

1. **S1**: `contentType` fixo, `createSignedUrl(..., { download })`, cabeçalhos `sandbox` no Caddy.
2. **S2**: `npm audit fix` e testes.
3. **R1**: páginas *Politique de confidentialité* e *Mentions légales*, aviso abaixo dos formulários, links no rodapé.
4. **R5**: auto-hospedar as fontes.
5. **S6**: CSP + `frame-ancestors`.

### Primeiro mês
> **Status (06/12/2026):** itens 6 a 11 implementados e testados de ponta a ponta numa pilha Supabase local (migration `20261206000007`, job de purga em `services/fabrication/src/retention.js`, aba admin *RGPD*, MFA obrigatório verificado também pela RLS, captcha ALTCHA sem terceiros, documentos em `docs/rgpd/`). Os documentos RGPD têm campos `[À COMPLÉTER]` (responsável, DPAs assinados).

6. **R2**: migration de retenção + cron de purga (banco e Storage).
7. **R3**: política de `delete` em `contact_messages`, rotas de apagamento e exportação, procedimento escrito.
8. **R4**: corrigir a base legal e o texto das caixas de seleção.
9. **S3**: MFA TOTP obrigatório para os admins.
10. **S4**: honeypot e captcha no formulário de fabricação, validação do nome, `diskStorage`.
11. **R6**: registro de tratamentos, lista de subcontratantes e DPAs, procedimento de violação.

### Primeiro trimestre
> **Status (06/12/2026):** S5 pronto em script (`bash scripts/deploy.sh backup`, restic), ainda não executado no servidor. S7, rotação de logs, usuário `deploy`, token interno forte e limites diários feitos. Adiados e documentados em [SECURITE-EXPLOITATION.md](SECURITE-EXPLOITATION.md) §6: papéis Postgres por serviço (S9), antivírus nos arquivos, dupla confirmação do e-mail, branch `main`.

12. **S5**: backups criptografados fora do servidor (UE) e teste de restauração.
13. **S7–S14**: endurecimentos de menor gravidade.
14. Processo: revisar `public.admins` a cada troca de diretoria; Dependabot; refazer esta auditoria uma vez por ano.

---

*Esta análise técnica não substitui um parecer jurídico. Para os textos legais finais (política, mentions légales), vale pedir uma revisão ao serviço jurídico ou ao DPO da CentraleSupélec.*
