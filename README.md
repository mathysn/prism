# Prism

Prism (prismjpg.com) est une galerie photos et vidéos personnelle, organisée en dossiers et sous-dossiers, auto-hébergée. Alternative simple à Google Photos, avec lecture vidéo HLS multi-résolution et une interface soignée (charte Verre, palette Prism Azur).

> En cours de développement : le monorepo, son outillage et l'environnement Docker de dev sont en place, les fonctionnalités arrivent story par story. L'avancement est suivi dans [docs/specs/user-stories.md](docs/specs/user-stories.md).

## Prérequis

- [Node.js](https://nodejs.org) 24 (voir `.nvmrc`)
- [pnpm](https://pnpm.io) 12 (version exacte dans le champ `packageManager` de `package.json`)
- [Docker](https://docs.docker.com/get-docker/) avec Docker Compose v2 (PostgreSQL, Redis et MinIO tournent en conteneurs)
- [ffmpeg](https://ffmpeg.org) 6 ou plus, avec `ffprobe`, libx264 et zscale (le worker convertit les vidéos ; les tests du worker l'utilisent aussi). Sans lui, les photos sont traitées et les vidéos attendent. Avec une carte NVIDIA et un ffmpeg compilé avec NVENC, l'encodage passe sur la carte.

## Démarrage

```bash
pnpm install
cp .env.example .env        # valeurs prêtes pour le dev local
docker compose up -d        # postgres, redis, minio + création des buckets
pnpm db:migrate             # crée les tables
pnpm db:seed                # utilisateur et dossiers de démo (facultatif)
pnpm user:create toi@exemple.fr   # ton compte : le mot de passe est demandé
pnpm dev                    # web, api et worker en mode watch
```

Il n'y a pas d'inscription publique : chaque compte se crée avec `pnpm user:create <email> [--name "Prénom"]` (mot de passe de 12 caractères minimum, saisi sans s'afficher ou lu sur l'entrée standard). On se connecte ensuite sur http://localhost:5173.

- Web : http://localhost:5173 (les appels `/api/*` sont relayés vers l'API)
- API : http://localhost:3000/health
- Console MinIO : http://localhost:9001 (identifiants `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` du `.env`)

L'API et le worker valident leur configuration au démarrage (schémas Zod) et s'arrêtent en listant chaque variable manquante ou invalide. Toutes les variables sont décrites dans `.env.example`.

`docker compose up -d` lance :

| Service      | Rôle                                                                 | Port local   |
| ------------ | -------------------------------------------------------------------- | ------------ |
| `postgres`   | PostgreSQL 18                                                        | 5432         |
| `redis`      | Redis 8 (files BullMQ, persistance AOF)                              | 6379         |
| `minio`      | Stockage S3 (API et console)                                         | 9000 et 9001 |
| `minio-init` | Tâche ponctuelle : crée les buckets `originals` et `derived`, privés | —            |

Les données sont dans des volumes Docker nommés et survivent à `docker compose down`. Pour repartir de zéro : `docker compose down -v`.

| Commande            | Rôle                                                 |
| ------------------- | ---------------------------------------------------- |
| `pnpm dev`          | Lance web, api et worker en mode watch               |
| `pnpm db:generate`  | Génère une migration après un changement de schéma   |
| `pnpm db:migrate`   | Applique les migrations en attente                   |
| `pnpm db:seed`      | Ajoute l'utilisateur et les dossiers de démo         |
| `pnpm user:create`  | Crée un compte (email, mot de passe demandé)         |
| `pnpm lint`         | ESLint avec règles typées, aucun avertissement admis |
| `pnpm typecheck`    | TypeScript strict dans chaque package                |
| `pnpm test`         | Tests Vitest de chaque package                       |
| `pnpm format`       | Formate le code avec Prettier                        |
| `pnpm format:check` | Vérifie le formatage sans rien modifier              |

Le schéma de base est dans `packages/db/src/schema.ts` et les migrations SQL générées dans `packages/db/drizzle/` : on ne les modifie pas à la main, on change le schéma puis on lance `pnpm db:generate`.

Pour cibler un seul package : `pnpm --filter @prism/api test`. Les parcours d'interface se testent avec Playwright : `pnpm --filter @prism/web test:e2e` (API simulée, lance le serveur Vite si besoin).

La CI GitHub Actions lance ces vérifications à chaque push et à chaque pull request.

## Structure

```
apps/web          Interface (SPA)
apps/api          API HTTP
apps/worker       Traitement des photos et des vidéos
packages/db       Schéma Drizzle et migrations, partagés par l'API et le worker
packages/shared   Code commun au front et au back
docs/specs        Spécifications et user stories (US-01 à US-30)
design/verre      Design system Verre et maquettes HTML des écrans
```

`packages/shared` et `packages/db` sont importés directement depuis leurs sources TypeScript (`@prism/shared`, `@prism/db`), sans étape de build.

## Stack prévue

React + Vite + Tailwind + shadcn/ui · Hono + Drizzle + PostgreSQL + Better Auth · BullMQ + Redis · sharp + ffmpeg · stockage S3 (MinIO / R2) · Docker Compose + Cloudflare Tunnel.

## Développer avec Claude Code

`CLAUDE.md` contient les conventions du projet. Le skill `/prism-us <num>` (`.claude/skills/prism-us/`) réalise une user story ; sans numéro, il propose la prochaine story disponible.
