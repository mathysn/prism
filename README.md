# Prism

Prism (prismjpg.com) est une galerie photos et vidéos personnelle, organisée en dossiers et sous-dossiers, auto-hébergée. Alternative simple à Google Photos, avec lecture vidéo HLS multi-résolution et une interface soignée (charte Verre, palette Prism Azur).

> En cours de développement : le monorepo et son outillage sont en place, les fonctionnalités arrivent story par story. L'avancement est suivi dans [docs/specs/user-stories.md](docs/specs/user-stories.md).

## Prérequis

- [Node.js](https://nodejs.org) 24 (voir `.nvmrc`)
- [pnpm](https://pnpm.io) 12 (version exacte dans le champ `packageManager` de `package.json`)

## Démarrage

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
```

| Commande            | Rôle                                                 |
| ------------------- | ---------------------------------------------------- |
| `pnpm lint`         | ESLint avec règles typées, aucun avertissement admis |
| `pnpm typecheck`    | TypeScript strict dans chaque package                |
| `pnpm test`         | Tests Vitest de chaque package                       |
| `pnpm format`       | Formate le code avec Prettier                        |
| `pnpm format:check` | Vérifie le formatage sans rien modifier              |

Pour cibler un seul package : `pnpm --filter @prism/api test`.

La CI GitHub Actions lance ces vérifications à chaque push et à chaque pull request.

## Structure

```
apps/web          Interface (SPA)
apps/api          API HTTP
apps/worker       Traitement des photos et des vidéos
packages/shared   Code commun au front et au back
docs/specs        Spécifications et user stories (US-01 à US-30)
design/verre      Design system Verre et maquettes HTML des écrans
```

`packages/shared` est importé directement depuis ses sources TypeScript (`@prism/shared`), sans étape de build.

## Stack prévue

React + Vite + Tailwind + shadcn/ui · Hono + Drizzle + PostgreSQL + Better Auth · BullMQ + Redis · sharp + ffmpeg · stockage S3 (MinIO / R2) · Docker Compose + Cloudflare Tunnel.

## Développer avec Claude Code

`CLAUDE.md` contient les conventions du projet. Le skill `/prism-us <num>` (`.claude/skills/prism-us/`) réalise une user story ; sans numéro, il propose la prochaine story disponible.
