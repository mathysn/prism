# Prism

Prism (prismjpg.com) est une galerie photos et vidéos personnelle, organisée en dossiers et sous-dossiers, auto-hébergée. Alternative simple à Google Photos, avec lecture vidéo HLS multi-résolution et une interface soignée (charte Verre, palette Prism Azur).

> Le code n'existe pas encore : ce dépôt contient la spec, les user stories et la charte graphique. Le développement avance story par story avec Claude Code.

## Démarrer avec Claude Code

1. Décompresse ce dossier, puis `git init && git add . && git commit -m "chore: project specs and design system"`.
2. Ouvre Claude Code à la racine : il lit `CLAUDE.md` automatiquement.
3. Lance `/us 1` pour initialiser le monorepo, puis `/us 2`, `/us 3`… Sans numéro, `/us` propose la prochaine story disponible.

## Contenu

- `CLAUDE.md` : contexte, conventions et commandes pour Claude Code.
- `docs/specs/` : spécifications, user stories (US-01 à US-30), note de cadrage, et `dossier-projet.html` (version mise en page).
- `design/verre/` : design system Verre en palette Prism Azur (tokens, guides et CSS des composants) et maquettes HTML des écrans.
- `.claude/skills/us/` : la commande `/us <num>`.

## Stack prévue

React + Vite + Tailwind + shadcn/ui · Hono + Drizzle + PostgreSQL + Better Auth · BullMQ + Redis · sharp + ffmpeg · stockage S3 (MinIO / R2) · Docker Compose + Cloudflare Tunnel.
