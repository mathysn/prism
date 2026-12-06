# Prism — guide pour Claude Code

Prism (prismjpg.com) est une galerie photos et vidéos personnelle, organisée d'abord en **dossiers et sous-dossiers**, alternative simple à Google Photos. Double objectif : usage quotidien et projet phare de portfolio. Développeur solo, budget minimal, auto-hébergé.

Réponds en français. Le code, les noms de fichiers, de variables et les messages de commit restent en anglais. Les textes de l'interface sont en français (voir le ton dans `design/verre/design-system/README.md`).

## Documents de référence

| Fichier | Contenu | Quand le lire |
| --- | --- | --- |
| `docs/specs/user-stories.md` | US-01 à US-30, critères d'acceptation, dépendances, statuts | Avant toute story (`/prism-us <num>`) |
| `docs/specs/specifications.md` | Spec fonctionnelle et technique : périmètre F1–F14, exigences non fonctionnelles, architecture, modèle de données, API, hypothèses | Pour le détail d'une fonction ou d'un choix technique |
| `docs/specs/contexte.md` | Note de cadrage d'origine (vision, stack, contraintes) | Pour comprendre une intention |
| `design/verre/design-system/README.md` | Charte Verre, palette Prism Azur : principes, couleurs, typo, espacements, mouvement, mise en page, iconographie, accessibilité | Avant toute story qui touche l'UI |
| `design/verre/design-system/tokens.json` + `tokens.css` | Tokens (clair et sombre) | Pour la config Tailwind et les variables CSS |
| `design/verre/design-system/components/<Nom>/` | Guide de chaque composant (README) et aperçu HTML | Avant de coder ce composant |
| `design/verre/design-system/components/bundle.css` | CSS de référence des composants (préfixe `vr-`) | À porter en React + Tailwind, pas à importer tel quel |
| `design/verre/maquettes/` | Maquettes HTML des écrans : `D-` desktop, `M-` mobile, `S-` états | Pour reproduire un écran |
| `docs/specs/dossier-projet.html` | Spec et US mises en page à la charte | Lecture humaine uniquement |

## Façon de travailler

- On avance **story par story** avec la commande `/prism-us <num>` (skill dans `.claude/skills/prism-us/`), dans l'ordre des numéros. Une story n'est commencée que si ses dépendances sont `Fait`.
- Rester dans le périmètre de la story. Ce qui relève d'une autre US est noté dans le compte rendu, pas codé.
- Quand un choix d'architecture se pose : donner la reco et l'alternative en une ligne.
- Privilégier des solutions simples, gratuites ou peu coûteuses.
- Les hypothèses de la spec (section « Hypothèses retenues ») s'appliquent tant que Mathys ne les a pas changées. Si une question ouverte bloque une story, la poser avant de coder.

## Stack

- **Monorepo** pnpm workspaces : `apps/web`, `apps/api`, `apps/worker`, `packages/shared`, `packages/db`.
- **Front** (`apps/web`) : React + Vite + TypeScript (SPA), Tailwind CSS + shadcn/ui, Motion, TanStack Query + TanStack Virtual, Vidstack (HLS), Uppy + tus, icônes Lucide.
- **API** (`apps/api`) : Node + Hono, PostgreSQL + Drizzle ORM, Better Auth, `@tus/server` + `@tus/s3-store`. Fichiers servis par URL signées, jamais en transit par l'API (sauf l'upload tus).
- **Worker** (`apps/worker`) : BullMQ + Redis, sharp (miniatures, aperçus WebP/AVIF, HEIC, EXIF), ffmpeg (HLS multi-résolution, NVENC si disponible).
- **Partagé** (`packages/shared`) : types et schémas Zod communs front / back.
- **Stockage** : interface S3 uniquement (MinIO en dev ; MinIO ou R2 en prod). Originaux toujours conservés, dérivés à côté.
- **Infra** : Docker Compose (postgres, redis, minio, api, worker, web), Cloudflare Tunnel en prod.

## Conventions de code

- TypeScript `strict` + `noUncheckedIndexedAccess` partout (chaque package étend `tsconfig.base.json`). TypeScript reste en 6.0 tant que typescript-eslint ne prend pas en charge la 7.
- Les versions communes à plusieurs packages sont dans le `catalog` de `pnpm-workspace.yaml` (`"catalog:"`). `@prism/shared` et `@prism/db` sont importés depuis leurs sources, sans build ; imports relatifs sans extension.
- Pas de `any`, pas de `@ts-ignore`, pas de cast non justifié.
- Tout contrat front/back (payloads, réponses, événements) est un schéma Zod dans `packages/shared` ; les types en sont inférés. Jamais de type dupliqué entre apps.
- API : chaque entrée est validée par Zod ; chaque requête vérifie l'appartenance (`owner_id`) ; erreurs HTTP explicites (400, 401, 403/404, 409).
- Base : toute modification de schéma passe par une migration générée (`drizzle-kit generate`).
- Worker : jobs idempotents, 3 tentatives avec backoff exponentiel ; un échec de dérivé ne touche jamais l'original.
- Variables d'environnement validées par Zod au démarrage ; `.env.example` tenu à jour.
- Nommage : fichiers en kebab-case, composants React en PascalCase, pas d'export par défaut hors pages et config.

## Conventions UI (charte Verre, palette Prism Azur)

- Les tokens de `design/verre/design-system/tokens.json` deviennent des variables CSS (thèmes clair et sombre) branchées dans la config Tailwind ; aucune couleur en dur dans les composants.
- Couleurs : neutres gris froids, accent bleu `accent` (#1563ee en clair, #5aa8ff en sombre). Les aplats d'accent importants (bouton principal, cases cochées, interrupteurs, coche de sélection, progression, bouton Importer mobile) utilisent le dégradé doux `--accent-grad` (tokens `accent-grad-1..3`) avec un reflet blanc de 1 px en haut. Le reflet nacré `--holo` (tokens `holo-1..4`) est réservé au logo et à un halo très atténué en haut des écrans, jamais derrière du texte. Sur verre sombre, l'accent devient `accent-on-dark` (cyan). Définitions de `--accent-grad` et `--holo` en tête de `components/bundle.css`.
- La marque s'écrit « Prism » : carré arrondi en `--holo` avec l'icône Lucide `triangle` en blanc.
- Les composants partent de shadcn/ui, restylés selon les guides `components/<Nom>/README.md` (correspondance shadcn indiquée dans chaque guide).
- Verre : `glass-dark` sur les photos (sélection, visionneuse, lecteur, toasts), `glass-fill` pour ce qui flotte (barre du haut, menus, panneau d'import, sheets), `surface` opaque pour les zones de travail calmes.
- DM Sans pour le texte, DM Mono pour les données (durées, tailles, débits, EXIF, raccourcis). `tabular-nums` sur les chiffres alignés.
- Mouvement : 150 / 200 / 300 ms, courbe `cubic-bezier(.3,.7,.2,1)`, coupé avec `prefers-reduced-motion`.
- Responsive : desktop ≥ 1024 px (barre latérale 248 px), tablette 768–1023 px (rail 64 px), mobile dès 360 px (TabBar, menus en Sheet, cibles ≥ 44 px).
- Accessibilité : contraste 4,5:1, focus visible 2 px `focus`, `aria-label` + infobulle sur toute icône seule, grille parcourable aux flèches.
- Textes : français, tutoiement, boutons qui nomment l'action (« Importer », jamais « OK »), pas d'emoji.

## Commandes

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm format                 # Prettier (format:check en CI)
pnpm --filter @prism/api test   # un seul package
```

Environnement de dev (US-02) :

```bash
cp .env.example .env        # une fois
docker compose up -d        # postgres, redis, minio + buckets originals/derived
pnpm db:migrate && pnpm db:seed   # tables + données de démo
pnpm dev                    # web (5173) + api (3000) + worker en watch
pnpm db:generate            # après un changement de packages/db/src/schema.ts
```

Base de données (US-03, paquet `@prism/db` depuis US-13) : schéma Drizzle dans `packages/db/src/schema.ts`, client `createDb`, migrations générées dans `packages/db/drizzle/` (jamais éditées à la main ; une migration de données passe par `drizzle-kit generate --custom`). Les requêtes métier restent dans chaque app (`apps/api/src/db/`). Les valeurs des enums viennent de `packages/shared/src/media.ts`. `folders.path` = ids des ancêtres `/{rootId}/…/{id}/` (helpers dans `folder-path.ts`, création en transaction dans `folders.ts`). Tests sur PGlite (Postgres en mémoire) via `@prism/db/testing` (`createTestDb`), sans Docker.

Contrats partagés (US-04) : `packages/shared/src` — `folder.ts` (règles de nom de dossier via `folderNameSchema`), `media.ts`, `pagination.ts`, `events.ts` (SSE), `upload.ts` (MIME acceptés, `MAX_UPLOAD_BYTES`). Dates en chaînes ISO 8601 sur le fil.

Authentification (US-05) :

```bash
pnpm user:create <email> [--name "Prénom"]   # seul moyen de créer un compte
pnpm --filter @prism/web test:e2e            # parcours Playwright (API simulée par page.route)
```

Better Auth dans `apps/api/src/auth/auth.ts` (tables `sessions`, `accounts`, `verifications`, `usePlural`), monté sur `/auth/*` ; cookie `__Secure-…session_token` httpOnly, Secure, SameSite=Lax, 30 jours glissants. Connexion limitée à 5 essais par minute et par IP (`sign-in-limiter.ts`, en-tête `X-RateLimit-Remaining`) ; l'IP vient du socket, ou de `CLIENT_IP_HEADER` derrière un proxy. Toute route déclarée après le middleware de session dans `app.ts` renvoie 401 sans session (`/health` et `/auth/*` exceptées) ; l'utilisateur est dans `c.var.user`. Chaque lecture ou écriture d'un dossier ou d'un média par id passe par `requireOwnedFolder` / `requireOwnedMedia` (`src/http/owned.ts`) : 404 pour un id inconnu, mal formé ou d'un autre compte. Erreurs `{ error, message }` via `ApiError`. Tests d'API : `src/testing/test-app.ts` (PGlite, `createSignedInUser`). Contrats dans `packages/shared/src/auth.ts` et `api-error.ts`.

Web : Tailwind v4 branché sur les tokens Verre (`apps/web/src/styles/index.css`, couleurs `bg-surface`, `text-muted`, etc. ; `rounded-*`, `backdrop-blur-*` et `font-sans` lisent directement les tokens ; racine à 16 px, texte à 14 px sur `body`).

Coquille (US-06), dans `apps/web/src` :
- Routes dans `router.tsx` (React Router 8, mode données) : `/connexion` publique, tout le reste derrière `RequireSession` puis `AppShell`. Une page déclare son titre et son fil d'Ariane avec `usePageMeta({ title, crumbs })` (`shell/page-meta.tsx`).
- Appels API : `apiFetch(path, { schema })` (`lib/api-client.ts`) avec un schéma de `@prism/shared` ; erreurs `ApiRequestError`. TanStack Query (`lib/query-client.ts`) : nouvelles tentatives sur réseau/5xx seulement, un 401 renvoie à la connexion. Afficher une requête avec `QueryView` (`components/states/`), qui gère chargement, erreur et vide.
- Composants shadcn/ui restylés Verre dans `components/ui/` (`Button`, `TextField`, `DropdownMenu`, `Tooltip`, `Sheet`, `Skeleton`) ; `components.json` et l'alias `@/` pour `pnpm dlx shadcn add`. `cn` = clsx + tailwind-merge.
- Thème : `theme/theme.ts` (système par défaut, choix gardé dans `localStorage` `prism.theme`, aussi lu par `index.html`), `useTheme()`. Motion via `motion/react`, `MotionConfig reducedMotion="user"` ; durées 150/200/300 ms.
- PWA : `public/manifest.webmanifest` et `public/icons/`.

Dossiers (US-07, US-08, US-09) :
- API : `GET /folders/:id` (`src/folders/`), `root` désigne la racine de l'utilisateur (créée au premier appel). Réponse `folderDetailSchema` : dossier et sous-dossiers avec `childCount` / `mediaCount` directs, fil d'Ariane depuis la racine ; sous-dossiers triés par `compareFolderNames` (tri naturel, partagé front/back).
- Web (`features/folders/`) : `/` = racine, `/f/:folderId` = autre dossier (`/f/<idRacine>` renvoie vers `/`). La racine s'affiche « Mes photos » quel que soit son nom stocké (`ROOT_LABEL`). Requêtes `folderKeys.detail(id)`. Grille de cartes parcourable aux flèches (`useGridNavigation`, un seul élément dans l'ordre de tabulation).
- Création (US-08) : `POST /folders` → 201 `folderSummarySchema`, 400 (`parseJsonBody` dans `src/http/validate.ts`), 404 parent, 409 nom pris (`isUniqueViolation`, `src/db/pg-errors.ts`). Front : `useCreateFolder` (`features/folders/create-folder.ts`, carte optimiste à id `pending-…`, helpers dans `folder-cache.ts`), `NewFolderDialog` (Dialog desktop, Sheet mobile), touche `N` via `useHotkey` (`lib/use-hotkey.ts`).
- Renommage (US-09) : `PATCH /folders/:id` → 200 `folderSummarySchema` (`renameFolder` dans `src/db/folders.ts`, ne touche que `name` : les `path` sont des ids), 400 aussi pour la racine, 404, 409. Front : `useRenameFolder` (`rename-folder.ts`, renommage optimiste dans tout le cache via `withRenamedFolder`), `RenameFolderDialog` sur `FolderNameDialog` (dialogue partagé avec la création), menu de carte `FolderCardMenu` (bouton « … », Sheet sur mobile) + clic droit (`components/ui/context-menu.tsx`) + `F2` sur la carte focalisée. Les mutations de dossiers partagent la clé `folderMutationKey` : le cache n'est rechargé qu'après la dernière.
- UI partagée : `components/ui/dialog.tsx`, `kbd.tsx`, `toaster.tsx` (Sonner, `showToast(tone, titre, raison)`) ; `useMediaQuery(DESKTOP_QUERY)` ; actions de page dans la barre du haut mobile via `TopBarActions` (`shell/top-bar-slot.tsx`).
- Fil d'Ariane (`shell/breadcrumb.tsx`) : replie les niveaux du milieu derrière un menu « … » tant qu'il déborde (mesuré, pas de seuil fixe) ; sur mobile, affiché sous la barre du haut dès 3 niveaux.

Import (US-10) :
- API (`src/uploads/`) : tus sur `/uploads` (`createUploadServer`, `@tus/server` en `handleWeb`), monté derrière la session. Id d'envoi = clé S3 `{ownerId}/{mediaId}/{nom}` (`upload-key.ts`, base64url dans l'URL), données dans le bucket originals (`createS3UploadStore`). `upload_sessions` relie l'envoi à son dossier et à son propriétaire (404 pour un autre compte). Fin d'envoi : `createUploadedMedia` (`src/db/media.ts`, suffixe « (1) » sur la contrainte `(folder_id, filename)`) puis job BullMQ (`createMediaQueue`, contrat `packages/shared/src/jobs.ts`). En test : `FileStore` dans un dossier temporaire et jobs en mémoire (`t.uploadDir`, `t.jobs`).
- Contrats : `uploadMetadataSchema`, `uploadRejectionMessages`, `UPLOADS_PATH` (`upload.ts`), `mediaPageSchema` (`media.ts`). `GET /folders/:id/media` (`src/media/media-routes.ts`), plus récents d'abord, curseur opaque.
- Web (`features/uploads/`) : `uploadManager` (état hors React, `useUploads()`), moteur Uppy + tus chargé à la demande (`uppy-engine.ts`). La page de dossier se déclare cible avec `useUploadTarget` ; `useUpload()` donne `pick()` (sélecteur de fichiers) et la Sheet mobile. `FileDropZone`, `UploadPanel` (desktop), `ImportSheet` et `UploadPill` (mobile) sont posés dans `AppShell`. Grille provisoire des médias : `features/media/media-grid.tsx` (requêtes `mediaKeys.folder(id)`, rechargées à la fin des envois par `useUploadRefresh`).
- E2E : `mockApi` simule tus (`holdUploads`, `releaseUploads()`, `uploads()`).

Import de dossiers (US-11) :
- Métadonnée tus `relativePath` (`Voyage/Japon/IMG.jpg`, nom compris), lue par `uploadMetadataSchema` en `directories`. L'API crée les sous-dossiers à la création de l'envoi (`ensureFolderPath`, idempotent : `ON CONFLICT DO NOTHING` puis lecture) et la session pointe sur le plus profond.
- Fichiers cachés et système : `isIgnoredUpload` / `isIgnoredEntryName` (`upload.ts`), écartés côté web, refusés côté API.
- Web : `readDroppedFiles` (`features/uploads/dropped-files.ts`) parcourt un dépôt ; `pick("folder")` ouvre le sélecteur `webkitdirectory` (flèche du bouton Importer) ; `uploadManager.add` prend des `File` ou des `ImportFile` `{ file, relativePath }`, `onFoldersCreated` prévient quand des sous-dossiers existent. E2E : `mockApi` recrée l'arbre (`treeBelow(folderId)`), `setFiles(<dossier>)` sur le sélecteur.

Reprise des imports (US-12) :
- API : `onIncomingRequest` rafraîchit la session (`touchUploadSession`) à chaque HEAD/PATCH/DELETE ; un HEAD sur un envoi complet sans média le crée (`finishIfComplete`). Le corps des PATCH passe par `endOnConnectionCut` (octets gardés si la connexion tombe). Purge : `purgeUploadSessions` (`src/uploads/purge-upload-sessions.ts`, 7 jours = `ABANDONED_UPLOAD_AFTER_MS`), planifiée par `startUploadCleanup` (BullMQ, file `maintenance`, toutes les 6 h, consommée par l'API). `t.datastore` en test.
- Web : id Uppy = `uploadKey` (`resume-store.ts`), donc même empreinte tus d'un onglet à l'autre. `ResumeStore` (`localStorage` `prism.uploads.unfinished`) ; `uploadManager.resume(files)`, `forget(key)`, `hideInterrupted()`, `leave()` (sur `pagehide`) ; statut `stalled` (« En attente ») hors ligne ou serveur injoignable, relancé par le moteur (`isTransientFailure`). UI : `InterruptedUploads` dans `UploadPanel` et `ImportSheet`, `useUpload().resume("files" | "folder")`.
- E2E : `mockApi({ cutUploads: true })` coupe chaque PATCH à la moitié du fichier (`setCutUploads`), `setUploadsDown` répond 503 ; `upload.patches` liste les offsets reçus.

Traitement des photos (US-13), dans `apps/worker/src` :
- `media/media-worker.ts` consomme la file `media` (`runMediaJob`) et relance toutes les 5 min les médias restés `pending`/`processing` sans job (`requeuePendingMedia`, délai de grâce 1 min). Options des jobs partagées : `MEDIA_JOB_OPTIONS` (`packages/shared/src/jobs.ts`).
- `media/process-media.ts` : `processMedia` lit `media.original_key` (clé de l'original, = id tus, posée par l'API), écrit les dérivés sous `{mediaId}/{kind}` dans le bucket derived, puis met à jour `media` et `media_variants` en une transaction (idempotent, upsert `upsertVariants`). Vidéos : `process-video.ts`.
- `photos/process-photo.ts` (pur, testé sur `apps/worker/fixtures/`) : `thumb` WebP 400 px côté court (1200 max côté long), `preview_avif` + `preview_webp` 2048 px côté long, blurhash 4×3, jamais agrandi, sans métadonnées. EXIF lu sur le bloc extrait par sharp (`photos/exif.ts`, exifr) ; date sans décalage lue dans `PHOTO_TIMEZONE`. HEIC : sharp précompilé ne décode pas le HEVC, `photos/decode.ts` passe par heic-decode (libheif en WebAssembly).
- Échecs : `UnreadablePhotoError` → `error` tout de suite (`UnrecoverableError`) ; sinon 3 tentatives puis `error` + message français (`MEDIA_ERROR_MESSAGES`). Stockage derrière `MediaStorage` (S3 ou mémoire en test).

Traitement des vidéos (US-14), dans `apps/worker/src` :
- File BullMQ `video` (l'API y envoie les vidéos, `mediaQueueName(type)`), consommée une à la fois (`setGlobalConcurrency(1)`) ; la file `media` garde les photos. Le balayage (`requeuePendingMedia`) remet en file photos et vidéos. Sans ffmpeg au démarrage, le consommateur vidéo ne démarre pas (les vidéos attendent).
- `videos/` : `probe.ts` (ffprobe → `VideoProbe` : taille affichée après rotation, codecs, HDR, date QuickTime/Apple avec décalage, GPS ISO 6709), `ladder.ts` (`planRenditions` : paliers 360p/720p/1080p mesurés sur le petit côté, jamais au-dessus de la source, 720p d'abord ; `hls_original` copié si H.264 8 bits 4:2:0 + AAC sans rotation, `copy_video` si seul le son change, sinon transcodé), `encode.ts` (`detectVideoTools` : NVENC testé par un encodage d'une image, sinon libx264 ; tone map HDR par zscale ; `renditionArgs`, `encodeRendition`, `extractFrame`), `playlist.ts` (playlist maître, codecs lus dans `avcC`, débits mesurés sur les segments), `ffmpeg.ts` (`run`, `runFfmpeg` avec `-progress` et arrêt par `AbortSignal`).
- `media/process-video.ts` : poster + miniature WebP + blurhash d'une image redressée, puis chaque rendu sous `{mediaId}/{kind}/` (`index.m3u8`, `init.mp4`, `seg_NNNNN.m4s`), puis la maîtresse `{mediaId}/hls_master` réécrite (URI relatives `hls_720p/index.m3u8`) ; `processing` jusqu'au dernier rendu, puis `ready`. Une reprise relit la maîtresse (`getDerived`) et saute les rendus déjà listés. Progression `job.updateProgress(MediaProgress)` (`packages/shared/src/jobs.ts`), à relayer en SSE `media.progress` (US-15). À l'arrêt, le job en cours est remis en attente (`moveToWait`, sans compter d'essai).
- Tests : vidéos générées par ffmpeg à la volée (`videos/testing/make-video.ts`, cache dans le dossier temporaire) ; ffmpeg doit être installé (CI : apt).

Traitements en direct (US-15) :
- API (`src/events/`) : `EventHub` (abonnés par utilisateur), `GET /events` (`event-routes.ts`, `streamSSE`, battement 25 s qui revérifie la session), `createMediaEventRelay` (événements BullMQ → `media.status` lu en base / `media.progress`, dans l'ordre par média) branché par `startQueueEvents` (`QueueEvents` des files `media` et `video`). `GET /media/processing` et `POST /media/:id/retry` dans `src/media/processing-routes.ts` (requêtes dans `src/db/processing.ts`) ; `MediaJobs` (`requeue`, `progressOf`) dans `uploads/media-queue.ts`. Contrats : `packages/shared/src/processing.ts`. En test : `t.hub`, `t.progress`.
- Web (`features/processing/`) : `useServerEvents` dans `AppShell` (client `ServerEvents`, reconnexion avec attente croissante, rechargement après une coupure), `applyServerEvent` (statut posé dans `mediaKeys.folder`, rechargements groupés), `progressStore` / `useMediaProgress`, `ProcessingButton` + `ProcessingPanel` (popover `components/ui/popover.tsx`, Sheet sur mobile), `useRetryMedia`. Vignettes : `features/media/media-grid.tsx` (blurhash en fondu une fois prête).
- E2E : `mockApi` remplace `EventSource` (`emitServerEvent`, `cutServerEvents`, `serverEventStreams`), `setMediaStatus`, `retried()` ; les médias de démo sont prêts, les imports en attente (`demoMediaId(folderId, i)`).

Grille de miniatures (US-16) :
- API : `GET /folders/:id/media?sort=date|name&cursor=&limit=` (`folderMediaQuerySchema`) ; `listFolderMedia` (`src/db/media.ts`) joint la variante `thumb` ; curseur JSON base64url qui porte son ordre. Tri par nom sur la colonne générée `media.name_key` (fonction SQL `media_name_key`, migration custom 0008). URL signées : `MediaUrlSigner` (`src/media/media-urls.ts`, `createS3MediaUrlSigner`, dépendance `mediaUrls` de `createApp`), fenêtre de 5 min pour garder la même URL (`SIGNED_URL_TTL_S`, `SIGNED_URL_WINDOW_S` dans `media.ts`) ; `S3_PUBLIC_ENDPOINT` = S3 vu du navigateur. Contrat : `mediaSchema.thumbUrl`. Seed : `pnpm db:seed --grid 10000 --email <compte>` (`seed-grid.ts`).
- Web (`features/media/`) : `MediaGrid` (`useWindowVirtualizer` par rangées, hauteur du dossier entier, page suivante à 6 rangées de la fin, `useVirtualFocus` pour le clavier), `MediaTile` (lien `?media=<id>` pour la visionneuse US-17, `Picture` blurhash puis miniature en fondu), `gridLayout(width)`, `formatDuration`. Requêtes `mediaKeys.grid(folderId, sort)` (`mediaKeys.folder(id)` couvre les deux ordres), pages `GridPage` avec `fetchedAt` (URL expirées → rechargement). Tri par dossier : `useMediaSort` (`localStorage` `prism.media.sort`). `components/ui/segmented-control.tsx` (Radix RadioGroup).
- E2E : `mockApi({ mediaCounts: { japon: 2000 } })`, miniatures PNG du faux S3 (`MOCK_S3`, `thumbRequests()`, `setThumbsExpired`), `mediaQueries()`. Mesure de fluidité à la demande : `PRISM_PERF=1 pnpm exec playwright test grid-performance --project=desktop` sur `vite build` + `vite preview`.

Visionneuse (US-17) :
- API : `GET /media/:id?sort=` (`src/media/media-detail-routes.ts`) → `mediaDetailSchema` : images signées (`imageVariantKinds`, sans HLS) et `siblings` (rang, total, `MEDIA_SIBLINGS` = 4 voisins de chaque côté, les plus proches d'abord). `mediaPlace` et `listMediaVariants` dans `src/db/media.ts`, ordre partagé avec la grille (`sideOf`, `orderOf`).
- Web (`features/viewer/`) : route `f/:folderId/m/:mediaId` = même `FolderPage` (la racine en `/f/root/m/:id`, `mediaUrl`), la coquille garde la page grâce à `pageKeyOf`. `MediaViewer` (Radix Dialog, chargé à la demande) : `placeOf` (place du média lue dans le dernier détail chargé), piste précédent / courant / suivant (`ViewerSlot`), FLIP Motion depuis la tuile (`flipFrom`, `fitBox`), swipe (`swipe.ts`), préchargement ±2 (`preloadImage`, `previewOf`, `supportsAvif`), pellicule `ViewerStrip`. La grille expose `MediaGridHandle` (`reveal`, `focus`) pour la fermeture ; les tuiles portent `data-media-id` et l'état d'historique `fromGrid`. Requêtes `mediaDetailKeys` (`media-api.ts`).
- E2E : `mockApi` sert `GET /media/:id` (`detailRequests()`), `holdPreviews` + `releasePreviews()` ; les médias de démo ont une taille (4032 × 3024, vidéos 1920 × 1080).

## Git

- Une branche par story : `us/NN-slug`. Commits en Conventional Commits : `feat(us-NN): …`.
- Ne pas pousser ni ouvrir de PR sans demande explicite.
- Ne jamais commiter `.env` ni de secrets.
