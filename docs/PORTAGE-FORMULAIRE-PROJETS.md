# Porte do formulário de projetos: `branchSarah` → `fabricsV2`

> Documento de referência para o Claude (e para quem for revisar) usar quando for portar o formulário de pedidos de projeto da `branchSarah` para a `fabricsV2`. Analisado em 24/11/2026.
>
> Ao começar o porte: leia este arquivo, confirme as **decisões em aberto** (§ 6) com o usuário e siga o **checklist** (§ 7). Para conferir algum detalhe do original, use `git show branchSarah:public/js/fabrics-contact-form.js` (não precisa trocar de branch).

---

## 1. Origem

| | |
|---|---|
| Branch | `branchSarah` (saiu da `main`, a versão antiga do site, em Express + SQLite + HTML estático gerado pelo Astro) |
| Commit | `975febe` — *rajout formulaire dans rejoindre* |
| Página | `/rejoindre`, seção `#contact` |

### O que portar e o que ignorar

| Arquivo na `branchSarah` | O que é | Portar? |
|---|---|---|
| `public/js/fabrics-contact-form.js` | **O formulário de verdade.** Script autônomo (sem dependências) que injeta o HTML e o CSS em `<div id="contact-form-container">` | **Sim** — é a especificação funcional (§ 2) |
| `src/routes/contact.js` | Back-end: recebe o multipart, salva arquivos em disco e grava uma linha num Excel | **Só a ideia.** Reescrever no padrão da V2 (§ 5) |
| `public/rejoindre/index.html` | Página reescrita à mão; troca o formulário Formspree pelo container do script | Não (a V2 tem `frontend/src/pages/Join.jsx`) |
| `public/js/ContactForm.js` e `src/ux/ContactForm.js` | Rascunho antigo de 3 etapas, duplicado nos dois lugares e **não usado** em nenhuma página | Não |
| `src_comp.zip` | Backup zipado da pasta `src/` | Não |
| `uploads/1795080357791-ecosysteme.JPG` | Arquivo de teste de upload (7,5 MB) commitado por engano | Não |
| `src/app.js` | Tratador de erros 500 **comentado** | Não (regressão) |
| `src/server.js` | Verificação de `SESSION_SECRET`/`CSRF_SECRET` **comentada** | Não (regressão) |
| `package.json` | Adiciona `xlsx@0.18.5` | Não (essa versão do pacote no npm tem vulnerabilidades conhecidas e não recebe mais correções) |
| `public/index.html` | Só um comentário solto antes do `</body>` | Não |

---

## 2. Especificação funcional

Formulário em várias etapas (*wizard*), todo em francês, com barra de progresso de 4 segmentos, um rótulo de etapa ("Étape 1 / 4 — …") e um caminho que muda conforme o perfil.

### 2.1 Fluxo

```
Étape 1 — Vos coordonnées
   │
   ├─ perfil = entreprise_collectivite ──▶ Étape 2B — Votre proposition
   │                                                │
   └─ qualquer outro perfil ───────────▶ Étape 2A — Votre besoin
                                                    │
                                     Étape 3 — Remarques et fichiers
                                                    │
                                     Étape 4 — Récapitulatif ──▶ envio
```

- "← Retour" volta pela pilha de etapas visitadas.
- "Suivant →" valida só a etapa atual antes de avançar.
- Enter num `input` (fora da etapa 4) equivale a "Suivant".
- Ao trocar de etapa, a página rola suavemente até o topo do formulário.

**Textos do cabeçalho:**
- Eyebrow: `Contact & demandes`
- Título: `Formulaire de contact`
- Intro: `L'association de CentraleSupélec, localisée à Metz, vous accompagne dans tous vos projets de conception technique, de modélisation et d'impression.`

**Nomes das etapas:**

| Chave | Rótulo |
|---|---|
| `1` | `Étape 1 / 4 — Vos coordonnées` |
| `2-interne` | `Étape 2 / 4 — Votre besoin` |
| `2-entreprise` | `Étape 2 / 4 — Votre proposition` |
| `3` | `Étape 3 / 4 — Remarques et fichiers` |
| `4` | `Étape 4 / 4 — Récapitulatif` |

### 2.2 Étape 1 — Vos coordonnées

| Campo (`name`) | Tipo | Obrigatório | Rótulo / opções |
|---|---|---|---|
| `quiEtesVous` | select | sim | **Qui êtes-vous ?** — `etudiant_cotisant` "Étudiant de CentraleSupélec cotisant" · `etudiant_non_cotisant` "Étudiant de CentraleSupélec non cotisant" · `personnel_interne` "Personnel interne à CentraleSupélec" · `entreprise_collectivite` "Entreprises, collectivités, organisations ..." · `autre` "Autre" |
| `autreProfilPrecision` | text | sim, se perfil = `autre` | **Veuillez préciser votre profil** (placeholder "Ex : ancien élève, partenaire...") |
| `email` | email | sim | **Adresse mail** (placeholder "nom@exemple.com") |
| `telephone` | tel | não | **Numéro de téléphone** (placeholder "06 12 34 56 78") |
| `website` | text oculto | — | Honeypot. Se vier preenchido, o envio é ignorado em silêncio |

> **Atenção:** não existe campo de **nome**. A V2 exige `name` em `contact_messages` e em `fab_requests` (§ 6).

### 2.3 Étape 2A — Votre besoin (todos os perfis, exceto empresas)

| Campo | Tipo | Obrigatório | Rótulo / opções |
|---|---|---|---|
| `besoinInterne` | select | sim | **Que souhaitez-vous faire ?** — "Impression 3D" · "Gravure ou découpe laser" · "Aide à la conception matérielle ou 3D" · "Service ou conseil autre" (o `value` é igual ao texto) |
| `autreBesoinInternePrecision` | text | sim, se "Service ou conseil autre" | **Précisez le service ou conseil souhaité** |
| `cadreProjet` | select | sim | **Dans quel cadre est votre projet ?** — "Projet entre élèves" · "Projet académique" · "Projet associatif" · "Projet personnel" · "Prestation externe" (rótulo: "Prestation externe (entreprises, associations...)") · "Autre" |
| `nomAssociation` | text | não; só aparece se "Projet associatif" | **Pour quelle association / club de CS ?** (placeholder "Ex : BDE, FabriCS, Club Robotique...") |
| `autreCadrePrecision` | text | sim, se cadre = "Autre" | **Précisez le cadre de votre projet** |

### 2.4 Étape 2B — Votre proposition (perfil `entreprise_collectivite`)

| Campo | Tipo | Obrigatório | Rótulo / opções |
|---|---|---|---|
| `besoinEntreprise` | select | sim | **Que souhaitez-vous faire ?** — "Prestation événementielle" · "Prestation technique" (rótulo: "Prestation technique (conception matérielle ou logicielle)") · "Autre demande" |
| `autreEntreprisePrecision` | text | sim, se "Autre demande" | **Précisez votre demande** |
| `detailProposition` | textarea (5 linhas) | sim | **Pourriez-vous détailler votre proposition ?** |

### 2.5 Étape 3 — Remarques et fichiers

| Campo | Tipo | Quando aparece | Rótulo |
|---|---|---|---|
| `remarques` | textarea (4 linhas), opcional | sempre | **Avez-vous d'autres remarques ?** (placeholder "Informations complémentaires, contraintes de délai...") |
| `fichier3d` | file, **um** arquivo, `.stl,.obj,.step,.stp,.3mf` | caminho 2A **e** `besoinInterne` = "Impression 3D" | **Fichier 3D (pour impression 3D)** — dica: "Formats : STL, OBJ, STEP, 3MF." |
| `images` | file, vários, `image/*,.svg,.dxf,.pdf` | caminho 2A **e** `besoinInterne` = "Gravure ou découpe laser" | **Images ou plans (pour gravure / découpe laser)** — dica: "Idéalement en vectoriel (SVG, DXF)." |
| `autresDocuments` | file, vários, qualquer tipo | sempre | **Autres documents** |

- **Limite:** 25 MB por arquivo, validado no navegador (`« nome » dépasse 25 Mo.`) e no servidor.
- O servidor aceita até 20 arquivos no total: `fichier3d` ≤ 5, `images` ≤ 10, `autresDocuments` ≤ 10.
- Ao escolher arquivos, aparece embaixo do campo a lista "nome — tamanho" (em o / Ko / Mo).

### 2.6 Étape 4 — Récapitulatif

Texto: `Vérifiez vos informations avant l'envoi.` Depois, uma lista "rótulo → valor", que omite os valores vazios:
- **Profil:** o texto da opção; se for "Autre", mostra `Autre — <precisão>`.
- **E-mail** e **Téléphone**.
- **No caminho empresa:**
  - **Demande:** o texto da opção, ou `Autre — <precisão>`;
  - **Proposition**.
- **No caminho interno:**
  - **Prestation:** o texto da opção, ou `Autre — <precisão>`;
  - **Cadre du projet:** o texto da opção, ou `Autre — <precisão>`; se for "Projet associatif" com nome preenchido, acrescenta ` (<asso>)`.
- **Remarques**.
- **Fichiers joints:** `nome (tamanho)`, um por linha.

Botões: "← Modifier" e "Envoyer la demande →" (fica desativado e passa a "Envoi en cours…" durante o envio).

### 2.7 Lógica condicional

- O **caminho** é `entreprise` se `quiEtesVous === 'entreprise_collectivite'`; em todos os outros casos é `interne`.
- O `fieldset` do caminho que não está ativo fica `disabled`, então seus campos **não são enviados**.
- Cada bloco condicional (`.fcs-cond`) só aparece quando o campo de origem tem o valor esperado. Quando está escondido, os inputs dele ficam `disabled` e os erros são limpos.
- Os campos de arquivo `fichier3d` e `images` só existem no caminho `interne`.

### 2.8 Validação e mensagens (no cliente)

| Etapa | Regra | Mensagem |
|---|---|---|
| 1 | perfil vazio | `Veuillez sélectionner votre profil.` |
| 1 | perfil = autre e precisão vazia | `Veuillez préciser votre profil.` |
| 1 | e-mail vazio | `Veuillez saisir votre adresse e-mail.` |
| 1 | e-mail fora de `^[^\s@]+@[^\s@]+\.[^\s@]+$` | `Adresse e-mail invalide.` |
| 1 | telefone preenchido e fora de `^\+?[\d\s.()-]{6,20}$` | `Numéro de téléphone invalide.` |
| 2A | prestação vazia | `Veuillez indiquer ce que vous souhaitez faire.` |
| 2A | "Service ou conseil autre" sem precisão | `Veuillez préciser le service ou conseil souhaité.` |
| 2A | cadre vazio | `Veuillez sélectionner le cadre de votre projet.` |
| 2A | cadre = Autre sem precisão | `Veuillez préciser le cadre de votre projet.` |
| 2B | pedido vazio | `Veuillez indiquer ce que vous souhaitez faire.` |
| 2B | "Autre demande" sem precisão | `Veuillez préciser votre demande.` |
| 2B | proposta vazia | `Veuillez détailler votre proposition.` |
| 3 | arquivo > 25 MB | `« <nome> » dépasse 25 Mo.` |

O erro aparece embaixo do campo (`role="alert"`, borda vermelha), e o foco vai para o primeiro campo inválido. O erro some quando o campo é editado.

### 2.9 Envio e resultado

- `POST /api/contact` com `FormData` (multipart), sem o honeypot e **sem token CSRF**.
- **Sucesso:** o formulário é substituído por
  - `Merci, votre demande a bien été envoyée.`
  - `Nous revenons vers vous très rapidement à l'adresse indiquée.`
  - um botão "Envoyer une autre demande", que reinicia o formulário.
- **Erro:** `Une erreur est survenue lors de l'envoi. Veuillez réessayer ou nous écrire directement.` O botão volta a ficar ativo.

### 2.10 Visual

O tema é escuro, com as cores da marca (que são as mesmas da V2):

| Elemento | Cor |
|---|---|
| Fundo | `#0b0b0c`, com a imagem `ecosysteme.JPG` coberta por um véu de 85 % |
| Blocos condicionais | `#141416` |
| Bordas | `#2b2b30` |
| Texto | `#f4f2ef` |
| Texto secundário | `#a7a4a0` |
| Grenade | `#7a1232` |
| Grenade claro | `#b3214a` |
| Erro | `#ff6b81` |

- **Formas:** cantos de 20 px e sombra no bloco; blocos condicionais com filete grenade à esquerda.
- **Layout:** e-mail e telefone em duas colunas a partir de 768 px; no recapitulativo, rótulo e valor em duas colunas a partir de 640 px.
- **CSS:** fica numa string dentro do JS e é injetado num `<style>`. Na V2, reescreva com os tokens de `frontend/src/styles/tokens.css` e as classes existentes (`.form`, `.field`, `.input`, `.btn`, `.alert`).

---

## 3. Back-end atual na `branchSarah` (só referência)

`src/routes/contact.js`:
1. Usa `multer.diskStorage` e grava os arquivos em `uploads/` como `${Date.now()}-${originalname}`.
2. Lê `data/suivi_demandes.xlsx` (se existir), acrescenta uma linha e regrava o arquivo.

Colunas: `Date, Profil, Precision_Profil, Email, Telephone, Prestation_Interne, Precision_Prestation, Cadre_Projet, Association, Precision_Cadre, Besoin_Entreprise, Precision_Entreprise, Detail_Proposition, Remarques, Fichier_3D, Images, Autres_Docs`.

3. Escreve tudo no console e responde `200 { success: true }`.

### Problemas — não reproduzir

- **Arquivos fora da pasta:** o nome do arquivo vem do cliente (`originalname`). Um nome com `../` pode gravar o arquivo fora de `uploads/`.
- **Sem validação no servidor:** não há validação, honeypot, limite de taxa nem CSRF (a proteção que existia foi removida).
- **Nada vai para o banco nem por e-mail.** O painel `/admin` (que lê `contact_messages` no SQLite) **não mostra** esses pedidos, e a equipe não recebe aviso.
- **Excel pouco confiável:** a gravação lê, modifica e regrava o arquivo inteiro. Dois envios simultâneos podem perder uma linha, e o arquivo cresce sem limite.
- **Arquivos 3D perdidos:** `Fichier_3D` registra só o primeiro arquivo, embora aceite até 5.
- **Detalhes de erro expostos:** em caso de erro, o servidor devolve `err.message` ao navegador.
- **`esc()` não escapa nada:** as entidades HTML se perderam no código (`'&': '&'`…). Os valores digitados aparecem no recapitulativo via `innerHTML` sem escape (self-XSS).
- **CSS:** `border-radius: 15;` é inválido (falta a unidade).
- **Comentário desatualizado:** o comentário do topo indica `public/scripts/`, mas o arquivo está em `public/js/`.

---

## 4. O que já existe na `fabricsV2`

| Recurso | Onde | Relação com o formulário |
|---|---|---|
| Formulário de contato simples (nome, e-mail, intenção, mensagem) | `frontend/src/pages/Join.jsx` (`ContactForm`), `services/contact/src/server.js` (`POST /messages`), tabela `contact_messages`, gateway `POST /api/contact` (reescreve o caminho fixo para `/messages`, com `contactLimiter`) | É o que o formulário da Sarah **substituiria ou complementaria** na página Rejoindre |
| Módulo de fabricação (pedido com arquivo, estimativa, orçamento, acompanhamento por token) | `pages/Fabrication.jsx`, `services/fabrication`, tabelas `fab_services` (`impression-3d`, `laser`, `cad`, `electronique`), `fab_requests`, bucket privado `fab-files` (50 MB, **1 arquivo**) | Sobrepõe-se ao caminho 2A com "Impression 3D", "Gravure ou découpe laser" e "Aide à la conception" |
| Faixas de preço | `fab_tier`: `etudiant`, `association`, `externe` (descontos em `fab_settings.discounts`) | Dá para derivá-las do perfil e do cadre (§ 5.2) |
| Admin | `MessagesAdmin.jsx` (mensagens), `FabricationQueue.jsx`/`FabricationInspect.jsx` (pedidos) | Os pedidos novos precisam aparecer num desses |
| Envio de e-mail | Serviço `email` (`POST /send` com `x-internal-token`), chamado por `contact` e `fabrication` | Avisar a equipe e, opcionalmente, quem enviou |
| i18n | `frontend/src/i18n/{fr,en,pt}.json` | Todos os textos do § 2 viram chaves nos 3 idiomas |
| Regras do projeto | `CLAUDE.md` | Schema **só por migration** em `supabase/migrations/`; regenerar os tipos depois; e-mail só pelo serviço central |

---

## 5. Proposta de implementação na V2

### 5.1 Banco (nova migration, por ex. `supabase/migrations/2026XXXX000006_project_requests.sql`)

```sql
create type public.project_profile as enum
  ('etudiant_cotisant', 'etudiant_non_cotisant', 'personnel_interne', 'entreprise_collectivite', 'autre');

create table public.project_requests (
  id              uuid primary key default gen_random_uuid(),
  profile         public.project_profile not null,
  profile_other   text check (char_length(profile_other) <= 160),
  name            text check (char_length(name) <= 120),          -- ver decisão 6.1
  email           text not null check (char_length(email) between 3 and 254),
  phone           text check (char_length(phone) <= 40),
  track           text not null check (track in ('interne', 'entreprise')),
  need            text not null,     -- chave: impression-3d | laser | cad | autre | evenementiel | technique | autre-demande
  need_other      text check (char_length(need_other) <= 300),
  frame           text,              -- eleves | academique | associatif | personnel | externe | autre (só interne)
  frame_other     text check (char_length(frame_other) <= 300),
  association     text check (char_length(association) <= 160),
  details         text check (char_length(details) <= 5000),     -- obrigatório no caminho entreprise
  remarks         text check (char_length(remarks) <= 5000),
  files           jsonb not null default '[]'::jsonb,            -- [{path, name, size, kind: fichier3d|images|autres}]
  locale          text not null default 'fr',
  status          public.message_status not null default 'new',
  created_at      timestamptz not null default now()
);
create index project_requests_created_idx on public.project_requests (created_at desc);

alter table public.project_requests enable row level security;
create policy "admins manage project requests" on public.project_requests
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 26214400);   -- 25 MB
create policy "admins read project files" on storage.objects
  for select to authenticated using (bucket_id = 'project-files' and (select private.is_admin()));
```

As inserções são feitas pelo serviço com a service role, sem policy de insert pública. Depois da migration, regenere os tipos TypeScript (`CLAUDE.md`).

### 5.2 Valores estáveis (os textos vão para o i18n)

Na V2, use **chaves ASCII** nos `value`, não o texto em francês como no original:

| Campo | Chaves |
|---|---|
| `need` (interne) | `impression-3d`, `laser`, `cad`, `autre` (as três primeiras = chaves de `fab_services`) |
| `need` (entreprise) | `evenementiel`, `technique`, `autre-demande` |
| `frame` | `eleves`, `academique`, `associatif`, `personnel`, `externe`, `autre` |

Faixa de preço derivada, se o pedido for encaminhado ao módulo de fabricação:

| Perfil / cadre | Faixa |
|---|---|
| `etudiant_cotisant` | `etudiant` |
| cadre `associatif` | `association` |
| `entreprise_collectivite` | `externe` |
| `etudiant_non_cotisant`, `personnel_interne`, `autre` | **decisão 6.3** |

### 5.3 Serviço `contact`

- Nova rota `POST /projects` em `services/contact/src/server.js`:
  - `multer.memoryStorage()` com `fileSize: 25 MB`, `files: 20` e `upload.fields([{fichier3d,5},{images,10},{autresDocuments,10}])`, seguindo o modelo de `receiveFile` em `services/fabrication/src/public.js`.
  - Schema `zod` com `discriminatedUnion('track', …)`, refletindo as regras do § 2.8. O servidor deduz o `track` do `profile`.
  - Rejeita o honeypot e confere extensões e tipos por campo.
  - Envia os arquivos ao bucket `project-files` com nome seguro (`<uuid>/<slug>.<ext>`, nunca `originalname` cru). Se a inserção falhar, apaga os arquivos (como faz `fabrication`).
  - Avisa a equipe pelo serviço `email`, com assunto `[FabriCS] Demande de projet — <need> — <email>` e o resumo em texto. Uma falha de e-mail não pode derrubar a requisição.
  - Responde `201 { id }` e erros genéricos, sem `err.message`.
- `packages/shared` já fornece `validate`, `asyncHandler`, `supabaseService`, `HttpError`.

### 5.4 Gateway

Em `services/gateway/src/server.js`, ao lado de `app.post('/api/contact', …)`:

```js
app.post('/api/contact/projects', contactLimiter, proxy(CONTACT_URL, () => '/projects'));
```

O proxy já deixa o multipart passar sem alteração (ver comentário sobre `fixRequestBody`).

### 5.5 Front-end

- Novo componente `frontend/src/components/ProjectForm.jsx` (ou dentro de `Join.jsx`), em React com `useState`. Ele reproduz as etapas, condicionais, validação e recapitulativo do § 2, usando as classes e tokens da V2 em vez do CSS embutido.
- Textos em `i18n/{fr,en,pt}.json`, por exemplo numa chave `projectForm.*`. O francês é o texto original do § 2; o inglês e o português são traduções.
- Envio com `api.contact.project(formData)` em `frontend/src/api/client.js` (o `request` já trata `FormData`), mais o campo `locale`.
- Tratar o `429` (limite de taxa) como o `ContactForm` já faz.
- Escapar o recapitulativo naturalmente pelo React (sem `innerHTML`).

### 5.6 Admin

- Lista e detalhe dos pedidos em `MessagesAdmin.jsx` (nova aba "Projets") ou num novo `ProjectsAdmin.jsx`, com mudança de status (`new/read/archived`).
- Rotas no serviço `content` (que já atende `/admin/messages`), ou no próprio `contact` com `/admin/*` no gateway.
- Downloads com links assinados de 10 minutos, passando por `toPublicSupabaseUrl` (branch `deployServer`) para funcionar no servidor com Supabase local.
- **Substitui o Excel.** Se a equipe ainda quiser planilha, adicione um botão "Exporter CSV" no admin, sem dependências novas (decisão 6.4).

### 5.7 Testes

- **Unitários:** testes do schema `zod` (caminhos interne/entreprise, condicionais, limites), no estilo de `services/fabrication/test/pricing.test.js`.
- **Smoke:** incluir em `scripts/test.sh` um envio de pedido com `--write`.

---

## 6. Decisões em aberto — perguntar ao usuário antes de implementar

1. **Nome:** o formulário original não pede nome. Acrescentar "Nom" (obrigatório?) na etapa 1? (Recomendado: sim, obrigatório, como no resto da V2.)
2. **Substituir ou complementar?** O formulário de projetos substitui o `ContactForm` simples da página Rejoindre, ou os dois convivem (por exemplo, abas "Une question" / "Un projet")?
3. **Faixa de preço** de `etudiant_non_cotisant`, `personnel_interne` e `autre`, se os pedidos forem para o módulo de fabricação.
4. **Excel:** a equipe precisa de exportação em planilha? Se sim, CSV pelo admin.
5. **Impressão 3D, laser e CAD:** esses pedidos devem **ir para o módulo de fabricação** (`fab_requests`, com estimador e orçamento), por exemplo com um botão "Continuer vers la fabrication" na etapa 2A, ou ficar todos em `project_requests`?
6. **E-mail de confirmação** para quem enviou, além do aviso à equipe?

---

## 7. Checklist do porte

- [ ] Confirmar as decisões do § 6
- [ ] Criar uma branch a partir de `fabricsV2` (por ex. `feat/formulaire-projets`)
- [ ] Migration `project_requests` + bucket `project-files` + RLS; regenerar os tipos
- [ ] Rota `POST /projects` no serviço `contact` (zod, multer, Storage, e-mail)
- [ ] Rota no gateway `/api/contact/projects` com limite de taxa
- [ ] `ProjectForm.jsx` + integração em `Join.jsx` + `api/client.js`
- [ ] Textos em `fr.json`, `en.json` e `pt.json`
- [ ] Tela no admin com download dos arquivos (links assinados)
- [ ] Testes unitários do schema + smoke test
- [ ] Testar no navegador: os 2 caminhos, cada condicional, arquivos acima do limite, honeypot, erro de rede, tela de sucesso, mobile
- [ ] **Não** levar: `xlsx`, `ContactForm.js`, `src_comp.zip`, `uploads/`, os trechos comentados de `app.js`/`server.js`
