# hub.jmcmg

Hub personnel : agrège dans **Supabase** tous mes repos GitHub et toutes mes
sessions Claude Code (cowork web + CLI local, sur n'importe quelle machine), et
les expose via un dashboard **Next.js** déployable en un clic sur **Vercel**.

```
GitHub ───┐
          ├──► Supabase (Postgres + RLS) ──► Next.js dashboard (Vercel)
~/.claude ┘
```

## Ce qui est ingéré

| Table                       | Source                                         | Contenu                                              |
| --------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| `repos`                     | API GitHub                                     | Tous les repos (publics + privés), métadonnées       |
| `claude_sessions`           | Commits GitHub + `~/.claude/projects/*.jsonl`  | Une ligne par session Claude (web ou local)          |
| `claude_session_commits`    | Commits GitHub avec un trailer `claude.ai/code/session_*` | Commits rattachés à chaque session         |
| `claude_session_prs`        | PRs GitHub référençant un `session_*`          | PRs rattachées                                       |
| `claude_session_messages`   | JSONL local                                    | Transcript complet (rôle, contenu, tokens)           |
| `machines`                  | `os.hostname()` côté script                    | Liste de tes ordis qui ont synchronisé               |
| `projects`, `tags`          | Manuel                                         | Groupage perso/pro/claude                            |

## 1. Créer le projet Supabase

1. Va sur https://supabase.com → **New project**
2. Récupère :
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key (⚠️ secret) → `SUPABASE_SERVICE_ROLE_KEY`
3. **Authentication → Users → Add user** (avec ton email). Récupère son `id` (UUID)
   → `SUPABASE_OWNER_USER_ID`. Toutes les données ingérées seront rattachées à
   ce user via RLS.
4. **SQL Editor → New query** → colle le contenu de
   [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql)
   → **Run**.

## 2. Configurer les variables locales

```bash
cp .env.example .env
```

Remplis :

- les 4 variables Supabase ci-dessus
- `GITHUB_TOKEN` : un Personal Access Token avec scope `repo`
  (https://github.com/settings/tokens). Fine-grained marche aussi.
- `GITHUB_USERNAME=jmcmg-creator`

## 3. Installer & synchroniser

```bash
npm install

# Scanne tous tes repos GitHub + détecte les sessions cowork
npm run sync:github

# Scanne ~/.claude/projects/ sur la machine courante
npm run sync:local

# Les deux d'un coup
npm run sync:all
```

À refaire sur chaque ordi pour `sync:local` (le hostname est conservé,
chaque session est rattachée à sa machine d'origine).

### Pré-remplir les projets (optionnel)

Une fois que `sync:github` a tourné une première fois, tu peux exécuter
[`supabase/seed.sql`](supabase/seed.sql) (SQL Editor de Supabase) pour
pré-créer les projets **Octopus**, **Veille presse**, **Éducation**, **Autres**
et les rattacher automatiquement aux bons repos. **Pense à remplacer l'UUID
placeholder par ton `SUPABASE_OWNER_USER_ID`** au début du fichier.

## 4. Lancer le dashboard en local

```bash
npm run dev
# → http://localhost:3000
```

Pages disponibles :
- `/` — vue d'ensemble (stats, sessions récentes)
- `/sessions` — liste filtrable de toutes les sessions Claude
- `/sessions/[id]` — détail d'une session (commits, PRs, transcript)
- `/repos` — tous les repos GitHub
- `/projects` — projets groupés (à enrichir manuellement)

## 5. Déployer sur Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/jmcmg-creator/octopus-pardo-planning)

Ou en CLI :

```bash
npm i -g vercel
vercel link
vercel env add NEXT_PUBLIC_SUPABASE_URL
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY
vercel env add SUPABASE_SERVICE_ROLE_KEY
vercel env add SUPABASE_OWNER_USER_ID
vercel env add GITHUB_TOKEN
vercel env add GITHUB_USERNAME
vercel env add CRON_SECRET     # optionnel : protège la route cron
vercel deploy --prod
```

### Cron auto

Le fichier [`vercel.json`](vercel.json) déclare un cron qui appelle
`/api/cron/sync-github` toutes les 6h. Vercel le trigger automatiquement sur
l'environnement de prod (plan Hobby = 1 cron, Pro = illimité).

Pour le sync local, c'est à toi de relancer `npm run sync:local` sur chaque
machine (ou de mettre un cron système).

## 6. (Optionnel) Sécurité supplémentaire

- Restreindre l'accès au dashboard derrière l'auth Supabase
  (à brancher si tu veux héberger publiquement).
- Régénérer le `GITHUB_TOKEN` régulièrement.
- Ne jamais exposer la `service_role` key côté client.

## Architecture

```
.
├── supabase/migrations/0001_initial_schema.sql   # toutes les tables + RLS + vues
├── scripts/
│   ├── sync-github.ts                            # ingère repos + sessions cowork
│   ├── sync-local-claude.ts                      # ingère ~/.claude/projects/*.jsonl
│   └── lib/                                      # supabase, github, claude-fs
├── app/                                          # Next.js (App Router)
│   ├── page.tsx                                  # dashboard
│   ├── sessions/                                 # liste + détail
│   ├── repos/                                    # liste repos
│   ├── projects/                                 # projets groupés
│   └── api/cron/sync-github/route.ts             # cron Vercel
├── lib/supabase.ts                               # client server-side
├── vercel.json                                   # config + cron
└── .env.example                                  # toutes les variables nécessaires
```
