# Projet : application de galerie photos & vidéos perso

## Vision
Une alternative à Google Photos, plus simple et mieux pensée, organisée en
**dossiers et sous-dossiers**, accessible partout en ligne, avec visionneuse
photo/vidéo et **choix de la résolution** pour les vidéos.
Interface ultra moderne, fluide et facile à utiliser.
Double objectif : usage quotidien personnel + projet phare de portfolio.

## Contraintes
- Développeur solo, étudiant : budget minimal, hébergement à faible coût.
- Le code doit être propre, typé et présentable (portfolio).
- Différenciation vs Immich / PhotoPrism : organisation par dossiers d'abord
  (eux sont centrés timeline) + UX soignée.

## Fonctionnalités
### V1
- Authentification
- Arborescence de dossiers / sous-dossiers (créer, renommer, naviguer, fil d'Ariane)
- Upload reprenable (glisser-déposer de fichiers et de dossiers entiers,
  arborescence conservée)
- Grille de miniatures virtualisée, lazy loading, placeholders blurhash
- Visionneuse plein écran (swipe, clavier, zoom)
- Lecture vidéo HLS multi-résolution (360p / 720p / 1080p / original) avec
  sélecteur de qualité
- Traitements en arrière-plan avec statut visible dans l'UI

### V2
- Déplacer / renommer par glisser-déposer, sélection multiple
- Corbeille
- Liens de partage de dossier avec expiration

### V3
- Vue timeline en complément des dossiers
- Carte des photos géolocalisées
- Recherche par date / lieu
- Détection de doublons

## Stack (TypeScript partout)
### Front — apps/web
- React + Vite + TypeScript (SPA, pas de SSR nécessaire)
- Tailwind CSS + shadcn/ui
- Motion (ex-Framer Motion) pour les transitions
- TanStack Query (données) + TanStack Virtual (grille)
- Vidstack (lecteur vidéo HLS avec menu de qualité)
- Uppy + tus (upload reprenable)

### API — apps/api
- Node + Hono (ou Fastify)
- PostgreSQL + Drizzle ORM
- Better Auth
- @tus/server branché sur le stockage S3
- Fichiers servis via URL signées (jamais en transit par l'API)

### Worker — apps/worker
- BullMQ + Redis
- sharp : miniatures + aperçus WebP/AVIF, support HEIC, lecture EXIF
  (date, GPS, appareil)
- ffmpeg : transcodage HLS multi-résolution (NVENC si GPU NVIDIA dispo)

### Partagé — packages/shared
- Types et schémas Zod communs front / back

### Stockage
- Interface S3 uniquement : MinIO en dev, MinIO auto-hébergé ou
  Cloudflare R2 / Backblaze B2 en prod
- Originaux toujours conservés, dérivés (miniatures, HLS) générés à côté

## Modèle de données (pistes)
- folders : id, parent_id, path (ex. /vacances/2025/japon), name, owner_id
- media : id, folder_id, type (photo/video), nom, taille, mime, EXIF,
  date de prise de vue, statut de traitement
- media_variants : media_id, kind (thumb, preview, hls_720p…), clé S3, dimensions

## Infra
- Monorepo pnpm workspaces
- Docker Compose : postgres, redis, minio, api, worker, web
- Hébergement prévu : PC perso / vieux PC sous Docker exposé via
  Cloudflare Tunnel (le transcodage est trop lourd pour un petit VPS)

## Comment m'aider
- Propose du code TypeScript strict, découpé proprement par app/package.
- Privilégie des solutions simples, gratuites ou peu coûteuses.
- Quand un choix d'architecture se pose, donne la reco + l'alternative
  en une ligne.
- Garde en tête la qualité UX (fluidité, animations, mobile) à chaque feature.