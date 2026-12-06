# User stories — Prism

Source : [Spécifications (Claude Doc)](https://claude.ai/artifact/Ncf2bodPg83wfR2fV4RHQP) (01/12/2026).
À placer dans le dépôt sous `docs/specs/user-stories.md`. Le skill `/prism-us <num>` lit ce fichier, réalise la story et met à jour son statut.

## Conventions

- **ID** : `US-NN`, ordre conseillé de réalisation. Les **dépendances** doivent être au statut `Fait` avant de commencer.
- **Statut** : `À faire` · `En cours` · `Fait`.
- **Réf.** : identifiant de fonction de la spec (F1 à F14) ou `Socle` pour les tâches techniques.
- Critères d'acceptation en cases à cocher : une story est `Fait` quand toutes sont cochées et que lint, typecheck et tests passent.
- Hypothèses de la spec appliquées tant qu'elles ne sont pas tranchées autrement : Hono, multi-utilisateur avec un seul compte au départ, MinIO, H.264 fMP4 pour HLS, SSE pour les statuts.

## Vue d'ensemble

| ID | Titre | Version | Réf. | Dépend de | Statut |
| --- | --- | --- | --- | --- | --- |
| US-01 | Initialiser le monorepo | V1 | Socle | — | Fait |
| US-02 | Environnement Docker de dev | V1 | Socle | US-01 | Fait |
| US-03 | Schéma de base de données | V1 | Socle | US-02 | Fait |
| US-04 | Schémas partagés front / back | V1 | Socle | US-01 | Fait |
| US-05 | Se connecter | V1 | F1 | US-03, US-04 | Fait |
| US-06 | Coquille de l'interface | V1 | Socle | US-05 | Fait |
| US-07 | Naviguer dans les dossiers | V1 | F2 | US-06 | Fait |
| US-08 | Créer un dossier | V1 | F2 | US-07 | Fait |
| US-09 | Renommer un dossier | V1 | F2 | US-07 | Fait |
| US-10 | Uploader des fichiers | V1 | F3 | US-07 | Fait |
| US-11 | Uploader un dossier entier | V1 | F3 | US-08, US-10 | Fait |
| US-12 | Reprendre un upload interrompu | V1 | F3 | US-10 | Fait |
| US-13 | Traiter les photos | V1 | F7 | US-10 | Fait |
| US-14 | Traiter les vidéos | V1 | F6, F7 | US-13 | Fait |
| US-15 | Suivre les traitements en direct | V1 | F7 | US-13 | Fait |
| US-16 | Parcourir la grille de miniatures | V1 | F4 | US-13 | Fait |
| US-17 | Visionneuse plein écran | V1 | F5 | US-16 | Fait |
| US-18 | Zoom, infos et téléchargement | V1 | F5 | US-17 | À faire |
| US-19 | Lire une vidéo en choisissant la qualité | V1 | F6 | US-14, US-17 | À faire |
| US-20 | Déployer sur le PC perso | V1 | Socle | US-19 | À faire |
| US-21 | Sélectionner plusieurs éléments | V2 | F8 | US-16 | À faire |
| US-22 | Déplacer par glisser-déposer | V2 | F8 | US-21 | À faire |
| US-23 | Supprimer vers la corbeille et restaurer | V2 | F9 | US-21 | À faire |
| US-24 | Purger la corbeille automatiquement | V2 | F9 | US-23 | À faire |
| US-25 | Créer un lien de partage | V2 | F10 | US-07 | À faire |
| US-26 | Consulter un dossier partagé | V2 | F10 | US-25, US-17 | À faire |
| US-27 | Vue timeline | V3 | F11 | US-16 | À faire |
| US-28 | Carte des photos | V3 | F12 | US-13 | À faire |
| US-29 | Rechercher par date et lieu | V3 | F13 | US-27 | À faire |
| US-30 | Détecter les doublons | V3 | F14 | US-13 | À faire |

---

## V1 : socle technique

### US-01 — Initialiser le monorepo
- **Statut** : Fait · **Réf.** : Socle · **Dépend de** : —

**En tant que** développeur, **je veux** un monorepo TypeScript strict outillé **afin de** coder chaque app proprement dès le départ.

Critères d'acceptation :
- [x] pnpm workspaces avec `apps/web`, `apps/api`, `apps/worker`, `packages/shared`, et un `tsconfig.base.json` en `strict` (+ `noUncheckedIndexedAccess`).
- [x] ESLint (typescript-eslint, règles typées) et Prettier configurés à la racine ; `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format` fonctionnent sur tout le dépôt.
- [x] Vitest configuré dans chaque package avec un test d'exemple qui passe.
- [x] CI GitHub Actions : install, lint, typecheck, test sur chaque push et PR.
- [x] `README.md` (présentation, prérequis, démarrage) et `CLAUDE.md` (conventions du projet, commandes).

Notes de réalisation :
- TypeScript est fixé en 6.0 (`~6.0.3`) : typescript-eslint 8 exige `<6.1.0`. À relever quand il prendra en charge TypeScript 7.
- `@prism/shared` est consommé depuis ses sources TypeScript, sans build. Le build de production de l'API et du worker reste à définir en US-20.
- Les apps ne contiennent qu'un point d'entrée minimal qui importe `@prism/shared`, à remplacer par le vrai code (US-02, US-05, US-06).
- Ajouts au-delà des critères : `pnpm format:check` (aussi en CI) et une règle ESLint contre les exports par défaut, hors config et `apps/web/src/pages`.
- Prettier ignore `docs/`, `design/`, `.claude/` et `CLAUDE.md`.
- La CI a été répétée en local sur une copie neuve (Windows) ; sa première exécution sur GitHub aura lieu au premier push.

### US-02 — Environnement Docker de dev
- **Statut** : Fait · **Réf.** : Socle · **Dépend de** : US-01

**En tant que** développeur, **je veux** lancer toutes les dépendances en une commande **afin de** développer sans rien installer à la main.

Critères d'acceptation :
- [x] `docker compose up` démarre postgres, redis et minio avec volumes persistants et healthchecks.
- [x] Un service d'init crée les buckets MinIO (`originals`, `derived`) et leur politique privée.
- [x] `.env.example` documente toutes les variables ; la config est validée par Zod au démarrage de l'API et du worker (échec explicite si une variable manque).
- [x] `pnpm dev` lance web, api et worker en mode watch.

Notes de réalisation :
- L'image officielle `minio/minio` n'est plus publiée sur Docker Hub : le compose utilise `pgsty/minio` et `pgsty/mc` (builds maintenus du même serveur, AGPLv3), versions épinglées. Alternative : `quay.io/minio/minio` si le registre redevient accessible, ou Garage / SeaweedFS (S3 compatibles).
- `minio-init` (image `mc`) est une tâche ponctuelle idempotente : `mc mb --ignore-existing` puis `mc anonymous set none` sur chaque bucket. Un accès anonyme à `http://localhost:9000/originals/` renvoie 403.
- Le `.env` racine sert à la fois à docker compose, à l'API et au worker (`tsx watch --env-file-if-exists`) et au serveur Vite (`envDir`). En dev, les apps utilisent le compte root MinIO ; un compte applicatif à droits limités viendra avec la mise en prod (US-20).
- Les fragments de schéma d'environnement communs (Postgres, Redis, S3) et `parseEnv` sont dans `packages/shared/src/env.ts` ; chaque app compose son schéma. Une valeur vide compte comme manquante ; l'erreur liste toutes les variables fautives puis le processus sort avec le code 1.
- Pour que `pnpm dev` lance quelque chose : l'API est un serveur Hono minimal (`GET /health`, contrat `healthResponseSchema`), le worker valide sa config puis s'arrête (pas encore de file, US-13), le web est une page Vite + React provisoire (vraie coquille en US-06) avec un proxy `/api` vers l'API.
- Ports publiés sur `127.0.0.1` uniquement. Postgres 18 monte son volume sur `/var/lib/postgresql` (nouvelle disposition de l'image 18).
- `allowBuilds: esbuild` ajouté dans `pnpm-workspace.yaml` (pnpm 12 bloque sinon le script d'install d'esbuild, requis par Vite et tsx).

### US-03 — Schéma de base de données
- **Statut** : Fait · **Réf.** : Socle · **Dépend de** : US-02

**En tant que** développeur, **je veux** le modèle de données en Drizzle avec migrations **afin de** stocker dossiers, médias et variantes.

Critères d'acceptation :
- [x] Tables `folders`, `media`, `media_variants`, `upload_sessions` conformes à la spec (colonnes, types, enums `media_type`, `media_status`, `variant_kind`).
- [x] Contraintes : unique `(parent_id, name)` sur folders, PK `(media_id, kind)` sur variants, FK avec `on delete cascade` là où c'est cohérent.
- [x] Index `(folder_id, taken_at)` sur media et index sur `folders.path`.
- [x] Migrations générées par drizzle-kit, appliquées par `pnpm db:migrate` ; script `pnpm db:seed` avec quelques dossiers de démo.

Notes : un dossier racine implicite par utilisateur (`parent_id` null). `path` matérialisé mis à jour en transaction.

Notes de réalisation :
- Schéma dans `apps/api/src/db/schema.ts` (reco : dans l'API tant qu'elle seule l'utilise ; alternative : un paquet `packages/db` quand le worker en aura besoin, US de traitement).
- Table `users` ajoutée dès maintenant pour les FK `owner_id` : colonnes du modèle `user` de Better Auth, à brancher en US-05 avec `usePlural: true` (sessions, comptes et vérifications arrivent avec US-05).
- `path` = ids des ancêtres (`/{rootId}/…/{id}/`), pas les noms : un renommage ne touche jamais `path`, seul un déplacement réécrit le sous-arbre (alternative : chemin par noms, lisible mais à réécrire à chaque renommage). Index `text_pattern_ops` pour `LIKE 'préfixe%'`.
- Une seule racine par utilisateur (index unique partiel `owner_id where parent_id is null`), nommée « Dossiers ». Noms de dossier non vides et sans `/` (contraintes CHECK).
- `media.taken_at` non nul, par défaut la date d'insertion (l'upload pose la date de modification, le worker la remplace par l'EXIF) ; index `(folder_id, taken_at, id)` pour la pagination par curseur.
- Valeurs des enums partagées dans `packages/shared/src/media.ts` (schémas Zod), réutilisées par `pgEnum` ; enum `upload_status` (`uploading`, `completed`, `failed`) ajouté pour `upload_sessions.status`.
- À trancher avec le pipeline photo : la spec prévoit un aperçu AVIF + WebP mais la PK `(media_id, kind)` n'admet qu'une ligne `preview` ; il faudra deux kinds (`preview_avif`, `preview_webp`) ou un seul format.
- Tests sur PGlite (Postgres en mémoire), sans Docker ; migrate et seed vérifiés aussi sur un PostgreSQL 16 réel. Docker n'était pas disponible pour l'essai avec le compose (PostgreSQL 18).
- Fusionnée dans `main` avec US-02 (PR #2), le 1er décembre 2026.

### US-04 — Schémas partagés front / back
- **Statut** : Fait · **Réf.** : Socle · **Dépend de** : US-01

**En tant que** développeur, **je veux** des schémas Zod communs **afin que** front et API parlent exactement le même contrat.

Critères d'acceptation :
- [x] `packages/shared` exporte les schémas et types : Folder, Breadcrumb, Media, MediaVariant, MediaStatus, payloads de création / renommage, page paginée par curseur, événements de statut.
- [x] Règles de nom de dossier centralisées (1 à 255 caractères, pas de `/`, trim) avec tests unitaires.
- [x] Liste des MIME acceptés et taille max (10 Go) exportées depuis un seul endroit.

Notes de réalisation :
- Fichiers : `folder.ts` (nom, Folder, Breadcrumb, FolderDetail, payloads), `media.ts` (Media, MediaVariant, MediaDetail), `pagination.ts`, `events.ts`, `upload.ts`, `primitives.ts` (uuid, dates ISO 8601).
- Nom de dossier : en plus du trim, normalisation Unicode NFC (un nom tapé sur macOS et sur Windows est le même pour la contrainte d'unicité) et refus des caractères de contrôle ; la longueur compte les caractères Unicode, pas les unités UTF-16. Messages d'erreur en français, prêts pour l'UI.
- Dates transmises en chaînes ISO 8601 (ce que produit `JSON.stringify`) ; le chemin matérialisé `path` et les clés S3 ne sortent pas de l'API (les variantes exposent une URL signée).
- 10 Go = 10 Gio (10 737 418 240 octets). Formats : MIME + extensions, car les navigateurs envoient souvent un type vide pour HEIC et MKV (`resolveAcceptedMime` se rabat alors sur l'extension) ; HEIF et `.m4v` ajoutés à la liste F3.
- Pagination : `?cursor=&limit=` (60 par défaut, 200 max), réponse `{ items, nextCursor }` ; le curseur est opaque, son encodage (taken_at, id) sera fait côté API en US-16.
- Événements SSE : union discriminée sur `type`, un seul événement pour l'instant (`media.status`) ; US-15 pourra en ajouter.

### US-05 — Se connecter
- **Statut** : Fait · **Réf.** : F1 · **Dépend de** : US-03, US-04

**En tant que** propriétaire, **je veux** me connecter avec mon email et mon mot de passe **afin que** mes médias restent privés.

Critères d'acceptation :
- [x] Better Auth branché sur PostgreSQL, session par cookie httpOnly, Secure, SameSite=Lax.
- [x] Pas d'inscription publique ; commande `pnpm user:create <email>` qui crée un compte.
- [x] Page de connexion avec erreurs claires ; limitation à 5 tentatives par minute et par IP.
- [x] Toutes les routes API hors auth renvoient 401 sans session ; déconnexion depuis le menu utilisateur.
- [x] Test : un utilisateur ne peut jamais lire un dossier ou un média d'un autre (403/404).

Notes de réalisation :
- Better Auth 1.7 sur `/auth/*` (tables `sessions`, `accounts`, `verifications` ajoutées au schéma Drizzle, migration `0001_auth`). Cookie `__Secure-better-auth.session_token` httpOnly, Secure, SameSite=Lax, y compris en dev (les navigateurs l'acceptent sur `http://localhost`, Safari excepté). Session de 30 jours, prolongée à chaque jour d'usage. Contrôle d'origine (CSRF) forcé, `PUBLIC_URL` étant la seule origine admise.
- Limitation : limiteur maison à fenêtre glissante, en mémoire, sur `POST /auth/sign-in/email` (5 essais par minute et par IP, réussis compris), qui renvoie `X-RateLimit-Remaining` pour afficher « Encore 2 essais avant une pause d'une minute » comme la maquette, puis 429 avec `Retry-After`. Le limiteur de Better Auth reste actif sur les autres routes d'auth. Alternative : le limiteur de Better Auth seul, sans le nombre d'essais restants. L'IP vient du socket, ou de l'en-tête du proxy nommé par `CLIENT_IP_HEADER` (`cf-connecting-ip` derrière Cloudflare Tunnel, à régler en US-20) ; un en-tête envoyé par le client est ignoré.
- `pnpm user:create <email> [--name]` : mot de passe de 12 caractères minimum, saisi masqué deux fois ou lu sur l'entrée standard ; crée l'utilisateur, son compte `credential` (scrypt) et son dossier racine dans une transaction. Nom par défaut tiré de l'email.
- 401 : toute route déclarée après le middleware de session, y compris une route inconnue (pas d'énumération) ; `/health` reste publique pour les healthchecks. Route `GET /me` ajoutée pour que le front sache qui est connecté.
- Cross-utilisateur : 404 (et non 403) pour un dossier ou un média d'un autre compte, comme pour un id inconnu ou mal formé, afin de ne rien révéler. Les routes dossiers et médias arrivent en US-07 et US-16/17 : le test passe par les gardes `requireOwnedFolder` / `requireOwnedMedia` derrière le vrai middleware de session ; ces US devront les utiliser et ajouter leur propre cas au test.
- Front : Tailwind v4 branché sur les tokens Verre et thème suivant le système posés dès maintenant pour la page de connexion (US-06 ajoute shadcn/ui, le routing et le reste de la coquille). Polices DM Sans et DM Mono auto-hébergées (`@fontsource`), sans appel à Google Fonts. Fond de la page de connexion : halo nacré `--holo` atténué au lieu de la mosaïque de photos de la maquette, puisqu'aucune photo n'est visible avant connexion. Après connexion, écran provisoire (barre du haut + menu utilisateur avec « Se déconnecter ») en attendant la coquille d'US-06.
- Tests : 55 tests d'API (PGlite), 7 tests web, 10 parcours Playwright (desktop et mobile, API simulée) ; parcours réel connexion, rechargement, déconnexion vérifié dans Chromium avec PostgreSQL 16.

### US-06 — Coquille de l'interface
- **Statut** : Fait · **Réf.** : Socle · **Dépend de** : US-05

**En tant qu'**utilisateur, **je veux** une interface moderne et cohérente **afin que** l'app soit agréable dès le premier écran.

Critères d'acceptation :
- [x] React + Vite + Tailwind + shadcn/ui ; routing côté client avec routes protégées (redirection vers la connexion).
- [x] Layout : barre supérieure (fil d'Ariane, bouton Importer, menu utilisateur), zone de contenu ; responsive dès 360 px.
- [x] Thème clair / sombre suivant le système, transitions Motion ≤ 300 ms, respect de `prefers-reduced-motion`.
- [x] Client API typé (RPC Hono ou fetch + schémas shared) et TanStack Query configuré ; états chargement / erreur / vide génériques.
- [x] Manifest PWA et icônes (installable, pas de mode hors ligne).

Notes de réalisation :
- Routing : React Router 8 en mode données (`createBrowserRouter`, `src/router.tsx`). `/connexion` est la seule route publique ; les autres passent par `RequireSession`, qui renvoie vers `/connexion?suite=<page>` puis ramène à la page demandée après connexion (seuls les chemins internes sont acceptés, pas `//hôte`). Une adresse inconnue affiche « Cette page n'existe pas » dans la coquille. Après une déconnexion, `suite` garde la page quittée.
- Client API : `fetch` + schémas Zod de `packages/shared` (`src/lib/api-client.ts`), plutôt que le client RPC de Hono qui obligerait le web à importer les types de l'API (alternative : `hc<AppType>`, à reconsidérer si les routes se multiplient). Toute erreur devient une `ApiRequestError` (`http`, `network`, `contract`) avec le message français de l'API ou un message par statut. TanStack Query : 2 nouvelles tentatives seulement sur réseau, 5xx, 408 et 429 ; un 401 sur n'importe quelle requête vide la session et renvoie à la connexion. La session (`GET /me`) est une requête TanStack Query.
- États génériques dans `src/components/states/` : `LoadingState` (squelettes, jamais de spinner plein écran), `ErrorState` (ce qui a échoué, pourquoi, « Réessayer »), `EmptyState` (illustration de la charte + actions) et `QueryView` qui choisit entre les trois et garde les données affichées si un rafraîchissement échoue.
- shadcn/ui : composants écrits à la main sur `radix-ui` et `vaul`, comme le CLI les génère, puis restylés selon les guides Verre (`DropdownMenu`, `Tooltip`, `Sheet`, `Skeleton`) ; `components.json` et l'alias `@/` sont en place pour `pnpm dlx shadcn add` (le registre shadcn n'était pas joignable depuis l'environnement de dev). `cn` passe à `clsx` + `tailwind-merge`.
- Layout Verre : barre latérale de 248 px (≥ 1024 px), rail d'icônes de 64 px avec infobulles (768–1023 px), barre du haut en verre (60 px : fil d'Ariane, Importer, avatar ; 52 px sur mobile : retour au parent et titre), TabBar mobile avec Dossiers, Importer au centre et Plus (compte, thème, déconnexion dans une Sheet). Lien d'évitement « Aller au contenu ». Halo nacré atténué en haut à droite.
- Importer est affiché mais désactivé (« L'import arrive bientôt ») jusqu'à US-10. Les entrées Timeline, Carte, Recherche, Corbeille, etc. de la barre latérale et de la TabBar arriveront avec leurs stories ; la page d'accueil affiche un état vide en attendant les dossiers (US-07).
- Thème : suit le système par défaut ; choix Système / Clair / Sombre dans le menu du compte (et la Sheet Plus sur mobile), gardé dans `localStorage` (`prism.theme`) et appliqué avant le premier rendu par un script dans `index.html` (pas de flash). La couleur de la barre du navigateur (`theme-color`) suit le thème. Tranche la question ouverte « Thème » de la spec : suivi du système.
- Mouvement : apparition des pages en fondu 200 ms (Motion), menus 150 ms, Sheets 300 ms (au lieu des 500 ms de vaul) ; avec `prefers-reduced-motion`, la page apparaît sans animation et les transitions CSS sont coupées. Un test vérifie qu'aucune transition ne dépasse 300 ms.
- Correction au passage : la racine HTML repasse à 16 px (le texte reste à 14 px, 15 px sur mobile, sur `body`). À 14 px, toutes les tailles en rem de Tailwind (espacements, `text-sm`, `h-12`…) étaient réduites de 12,5 %.
- PWA : `manifest.webmanifest` (standalone, `lang` fr), icônes 192 et 512 px, icône maskable 512 px, `apple-touch-icon` 180 px et favicon SVG, générés depuis la marque (carré `--holo` et triangle). Pas de service worker : Chromium n'en exige plus pour l'installation ; un test vérifie qu'il ne remonte aucune erreur d'installabilité.
- Tests : 35 tests unitaires web (client API, politique de nouvelle tentative, thème, redirection, états, rendu des routes), 33 parcours Playwright desktop et mobile (redirection et retour, API indisponible puis « Réessayer », barre latérale, rail, mobile à 360 px sans défilement horizontal, thème système et manuel, mouvement réduit, durées ≤ 300 ms, manifest et installabilité). Vérification visuelle à 1440, 900, 390 et 360 px, en clair et en sombre.
- Suites : le bundle de production fait 783 Ko (246 Ko gzip), à découper par route (`lazy`) quand les écrans arriveront ; `Retour` du navigateur pour fermer une Sheet sur Android, à voir avec les menus contextuels (US-08/09).

---

## V1 : dossiers

### US-07 — Naviguer dans les dossiers
- **Statut** : Fait · **Réf.** : F2 · **Dépend de** : US-06

**En tant que** propriétaire, **je veux** parcourir mes dossiers et sous-dossiers **afin de** retrouver mes médias comme sur mon disque.

Critères d'acceptation :
- [x] `GET /folders/:id` renvoie le dossier, son fil d'Ariane et ses sous-dossiers ; `root` désigne la racine de l'utilisateur.
- [x] L'URL reflète le dossier courant (`/f/:folderId`) ; un lien direct ouvre le bon dossier ; précédent / suivant du navigateur fonctionnent.
- [x] Fil d'Ariane cliquable, tronqué au milieu avec menu sur mobile quand il est trop long.
- [x] Les sous-dossiers s'affichent avant les médias, triés par nom (tri naturel : « 2 » avant « 10 »).
- [x] État vide explicite avec appel à l'action « Importer » ou « Nouveau dossier ».

Notes de réalisation :
- API : `GET /folders/:id` (`apps/api/src/folders/`) passe par `requireOwnedFolder` (404 pour un id inconnu, mal formé ou d'un autre compte) ; `root` renvoie la racine de l'utilisateur, créée au premier appel. Le contrat `folderDetailSchema` gagne `childCount` et `mediaCount` (contenu direct) sur le dossier et chaque sous-dossier, pour le compteur des cartes et l'état vide ; comptés en deux requêtes groupées.
- Tri naturel : `compareFolderNames` dans `packages/shared` (`Intl.Collator` fr, numérique, insensible à la casse et aux accents, départage stable), appliqué par l'API et réutilisable par le front (insertion optimiste en US-08). Alternative : collation ICU de PostgreSQL (`und-u-kn-true`), écartée car PGlite ne la gère pas en test.
- Adresses : `/` pour la racine, `/f/:folderId` pour les autres ; `/f/<idRacine>` redirige vers `/`. Dossier inconnu : « Ce dossier est introuvable » et lien de retour. Pendant le chargement d'un sous-dossier, titre et fil d'Ariane viennent du cache du parent, sans clignotement. La racine s'affiche « Mes photos » quel que soit son nom stocké (« Dossiers »).
- Fil d'Ariane : les niveaux du milieu se replient un par un derrière un bouton « … » (menu des dossiers masqués) tant que le chemin déborde, la racine et le dossier courant restant visibles ; recalculé au redimensionnement. Sur mobile, la barre du haut garde le retour au parent et le titre (maquette M-Dossier), et le fil d'Ariane s'affiche dessous dès 3 niveaux.
- Cartes de dossier : variante `--empty` de FolderCard (fond teinté, icône dossier, nom, compteur) pour tous les dossiers en attendant les miniatures ; la couverture par la dernière photo viendra avec la grille (US-16). Grille 2 / 4 / 5 / 6 colonnes (mobile, tablette, 1024 px, 1280 px : 6 colonnes dès 1024 px rendaient les noms illisibles à côté de la barre latérale). Grille parcourable aux flèches, Début et Fin, un seul élément dans l'ordre de tabulation.
- Médias : la section « Photos et vidéos » n'affiche pour l'instant que le nombre d'éléments, la grille arrive en US-16. Les « Importer » et « Nouveau dossier » de l'état vide sont désactivés avec une explication jusqu'à US-10 et US-08.
- Hors périmètre, notés pour plus tard : l'arborescence des dossiers dans la barre latérale (maquette DSidebar), le tri Date / Nom et le bouton Partager de l'en-tête de dossier (US-16, US-25), le compteur de la barre latérale.
- Tests : 11 tests d'API (racine, fil d'Ariane, tri naturel, compteurs, cloisonnement entre comptes, ids invalides), 25 tests unitaires web (libellés, repli du fil d'Ariane, navigation aux flèches, rendu des routes), 11 parcours Playwright joués sur desktop et mobile (ordre naturel, adresse et historique, lien direct et rechargement, racine unique, état vide, dossier introuvable, fil d'Ariane replié et son menu à 800 et 360 px, flèches). Vérification visuelle à 1440, 800 et 360 px en clair et en sombre ; pas de vérification sur la vraie pile (pas de Docker dans l'environnement), l'API étant testée sur PGlite.

### US-08 — Créer un dossier
- **Statut** : Fait · **Réf.** : F2 · **Dépend de** : US-07

**En tant que** propriétaire, **je veux** créer un sous-dossier dans le dossier courant **afin d'**organiser mes médias.

Critères d'acceptation :
- [x] `POST /folders` (parentId, name) valide le nom avec le schéma partagé ; 409 si le nom existe déjà dans le parent.
- [x] Bouton « Nouveau dossier » + raccourci clavier (`N`) ; saisie inline ou dialog, validation à Entrée, annulation à Échap.
- [x] Le dossier apparaît immédiatement (mise à jour optimiste, annulée en cas d'erreur avec un toast).

Notes de réalisation :
- API : `POST /folders` (`apps/api/src/folders/folder-routes.ts`) lit le corps avec `parseJsonBody` (`src/http/validate.ts`, schéma partagé `createFolderInputSchema`) : 400 avec le message français du schéma (nom vide, « / », trop long, caractère invisible) ou « La requête est invalide. » ; parent vérifié par `requireOwnedFolder` (404 s'il n'est pas à l'utilisateur) ; 409 « Un dossier « Tokyo » existe déjà ici. » sur la contrainte unique `(parent_id, name)`, détectée par `isUniqueViolation` (`src/db/pg-errors.ts`). Réponse 201 : `folderSummarySchema` avec compteurs à 0. Le nom est stocké normalisé (trim + NFC) ; l'unicité reste sensible à la casse, comme la base (« photos » et « Photos » peuvent coexister).
- Saisie : dialog (maquette D-NouveauDossier) plutôt qu'inline, avec le chemin du parent en contexte (« Dans Vacances › 2025 › Japon ») ; sur mobile, Sheet avec le champ en haut (guide Dialog). Validation à l'envoi seulement (jamais à la frappe) : règles partagées puis noms déjà présents dans le dossier, affichés dans le champ ; le 409 du serveur reste le filet (nom pris depuis un autre appareil).
- Accès : bouton « Nouveau dossier » avec la touche `N` dans l'en-tête du dossier (desktop et tablette), touche `N` partout sauf pendant une saisie, dans un menu ou un dialogue, ou avec Ctrl / Cmd / Alt ; bouton de l'état vide activé ; sur mobile, bouton « Actions du dossier » (…) de la barre du haut qui ouvre une Sheet (maquette M-Actions) avec, pour l'instant, la seule action « Nouveau dossier ». La barre du haut gagne un emplacement d'actions de page (`TopBarActions`, portail).
- Optimiste : la carte apparaît tout de suite, à sa place dans le tri naturel, estompée et non cliquable (« création en cours ») ; remplacée par le vrai dossier à la réponse, retirée avec un toast d'erreur (« Impossible de créer « Nara » » + la raison) si l'API refuse ou ne répond pas. Le dossier est rechargé quand la dernière création se termine, pour ne pas effacer les cartes encore en attente.
- Toasts : Sonner (correspondance shadcn du guide Toast), cartes Verre en verre sombre, en bas à gauche sur desktop et au-dessus de la TabBar sur mobile, 4 s, 3 au plus. Fond `glass-dark-hover` (70 %) plutôt que `glass-dark` (55 %), trop clair pour le contraste 4,5:1 de la seconde ligne sur une page claire sans photo. Pas de toast de succès : la carte qui apparaît suffit. Alternative écartée : un petit store de toasts maison.
- Suites : « Importer ici », « Renommer » (US-09), « Partager » (US-25) etc. rejoindront la Sheet d'actions mobile ; le menu contextuel des cartes viendra avec US-09.
- Tests : 15 tests d'API (création, profondeur, normalisation, 5 noms refusés, 4 corps invalides, 409, même nom dans un autre parent, parent d'un autre compte), 15 tests unitaires web (cache optimiste, contrôle du nom, contexte, mutation avec succès, 409 et coupure réseau), 6 parcours Playwright joués sur desktop et mobile (création optimiste puis lien, Échap et Annuler, erreurs dans le champ, refus serveur et réseau avec toast, état vide, touche `N`). Vérification visuelle à 1440 et sur Pixel 7, clair et sombre.

### US-09 — Renommer un dossier
- **Statut** : Fait · **Réf.** : F2 · **Dépend de** : US-07

**En tant que** propriétaire, **je veux** renommer un dossier **afin de** corriger ou clarifier son nom.

Critères d'acceptation :
- [x] `PATCH /folders/:id` met à jour le nom et, dans la même transaction, le `path` du dossier et de tous ses descendants.
- [x] Renommage depuis le menu contextuel du dossier et via `F2` ; mêmes règles de validation et de conflit que la création.
- [x] Les clés S3 ne changent pas (test qui le vérifie).
- [x] La racine ne peut pas être renommée.

Notes de réalisation :
- `folders.path` est fait d'ids d'ancêtres (US-03) : renommer ne change aucun `path`. La transaction verrouille la ligne et n'écrit que `name` et `updated_at` ; un test vérifie que les `path` du dossier et de ses descendants restent identiques et que le fil d'Ariane suit.
- Réponses : 200 avec le dossier et ses compteurs (`folderSummarySchema`), 400 (règles du nom partagées, ou racine par id ou par alias `root` : « « Mes photos » ne peut pas être renommé. »), 404 (inconnu ou autre compte), 409 « Un dossier « X » existe déjà ici. ». Même nom : 200 sans écriture ; changer seulement la casse est permis (unicité sensible à la casse, comme la création). Alternative pour la racine : un 403 avec un nouveau code `forbidden`.
- Front : clic droit sur une carte (menu contextuel), bouton « … » en haut à droite de la carte (au survol ou au focus à la souris, toujours visible au doigt, Sheet sur mobile), `F2` sur la carte qui a le focus (Maj+F10 ouvre aussi le menu). Sur mobile, « Renommer » est aussi dans les actions du dossier courant (maquette M-Actions), sauf à la racine. Dialogue commun avec la création (`FolderNameDialog`), nom actuel présélectionné.
- Mise à jour optimiste dans tout le cache (carte replacée dans l'ordre naturel, titre, fils d'Ariane des dossiers en dessous), ancien nom remis + toast si refus ; le cache n'est rechargé qu'à la fin de la dernière création ou du dernier renommage.
- Pas encore de façon de renommer le dossier courant sur desktop (il se renomme depuis son parent) ; à prévoir avec l'en-tête de dossier (US-16) ou l'arborescence de la barre latérale.

---

## V1 : upload

### US-10 — Uploader des fichiers
- **Statut** : Fait · **Réf.** : F3 · **Dépend de** : US-07

**En tant que** propriétaire, **je veux** glisser-déposer des photos et vidéos dans un dossier **afin de** les y importer.

Critères d'acceptation :
- [x] `@tus/server` monté sur `/uploads` dans l'API, avec stockage S3 (`@tus/s3-store`) vers `originals/{owner_id}/{media_id}/{nom}` ; authentification requise.
- [x] Uppy + tus côté web : glisser-déposer sur toute la zone du dossier (overlay visuel) et bouton « Importer ».
- [x] Refus côté client et côté serveur des formats hors liste (JPEG, PNG, WebP, HEIC, GIF, MP4, MOV, MKV) et des fichiers > 10 Go, avec message clair.
- [x] À la fin de chaque fichier : ligne `media` en statut `en attente` et job BullMQ créés ; la vignette apparaît dans la grille avec son statut.
- [x] Panneau d'upload : progression globale et par fichier, débit, temps restant, annulation par fichier.
- [x] Conflit de nom dans un dossier : suffixe automatique « (1) », « (2) ».

Notes de réalisation :
- API (`apps/api/src/uploads/`) : `@tus/server` 2 (`handleWeb`) sur `/uploads`, derrière la session. L'id d'un envoi est sa clé S3 `{ownerId}/{mediaId}/{nom}` dans le bucket `originals` (`@tus/s3-store`, parts de 16 Mo, le `.info` de tus à côté), portée en base64url dans l'URL ; `Location` relative pour passer derrière le préfixe `/api`. HEAD, PATCH et DELETE vérifient que l'envoi est à l'utilisateur via `upload_sessions` (404 sinon) ; GET est refusé (les originaux se lisent par URL signée) ; un envoi terminé ne peut plus être annulé. Alternative écartée : id tus = id du média avec une table vers la clé (une requête de plus par PATCH).
- Contrôles serveur à la création : métadonnées tus validées par `uploadMetadataSchema` (partagé : `folderId`, `filename`, `filetype`, `lastModified`), format (415 `unsupported_media_type`), taille (413 `payload_too_large`, 10 Gio), fichier vide (400), dossier de l'utilisateur (404). Les messages (`uploadRejectionMessages`) sont les mêmes côté client.
- Fin d'un fichier : média `pending` (type, MIME, taille ; `taken_at` provisoire = date de modification envoyée par le navigateur, sinon maintenant, en attendant l'EXIF de US-13), session `completed`, job `process` dans la file BullMQ `media` (id du job = id du média, 3 tentatives, backoff exponentiel de 5 s ; contrat dans `packages/shared/src/jobs.ts`). Redis absent : le média reste `pending` et l'erreur est journalisée ; le worker devra reprendre les médias en attente sans job (US-13).
- Schéma (migration `0002_upload`) : `media.sha256` devient nullable, le worker le calculera en relisant l'original (US-13) plutôt que l'API à la fin de chaque envoi ; contrainte unique `(folder_id, filename)`.
- Conflits de nom : premier suffixe libre (« IMG_0001 (1).jpg ») choisi à l'insertion ; la contrainte unique départage deux fins simultanées (le perdant prend le suffixe suivant). La clé S3 garde le nom d'origine.
- Grille : `GET /folders/:id/media?cursor=&limit=` (plus récents d'abord, curseur sur `taken_at` + id). En attendant les miniatures, chaque tuile montre l'icône photo ou vidéo, le nom et un badge (En attente, Traitement, Prêt, Échec), avec « Afficher plus ». Tri, URL signées, miniatures et virtualisation restent à US-16 ; statuts en direct à US-15 (pour l'instant la grille se recharge à la fin de chaque envoi).
- Web (`apps/web/src/features/uploads/`) : Uppy (core + tus) chargé au premier import seulement (33 Ko gzip à part) ; l'état vit dans `UploadManager`, hors React. Morceaux de 50 Mo (sous la limite de 100 Mo par requête de Cloudflare), 3 fichiers à la fois, nouvelles tentatives tus sur coupure. Refus côté client avant tout envoi (« Format refusé », « Trop volumineux », « Fichier vide »), refus du serveur affiché sur la ligne du fichier ; le même fichier déposé deux fois dans un dossier pendant son envoi est marqué « Déjà en cours ».
- Dépôt : voile DropZone sur toute la zone du dossier, « Déposer dans « Japon » » ; écouté sur la fenêtre, si bien qu'un dépôt hors d'un dossier est ignoré au lieu d'ouvrir le fichier dans l'onglet. Un dossier déposé est ignoré avec un toast (US-11).
- Panneau : sur desktop et tablette, flottant en bas à droite (anneau de progression, « 17 / 40 · 4,1 Mo/s · 3 min restantes », Réduire, Fermer une fois tout envoyé), une ligne par fichier avec miniature locale, %, barre, Annuler (DELETE tus, le serveur jette les octets) ou Retirer. Sur mobile, le bouton Importer de la TabBar ouvre la Sheet M-Import (Photos, Appareil, Fichiers et la liste), et une pastille « 2 / 3 » au-dessus de la TabBar la rouvre. Le bouton Pause de la maquette mobile n'est pas fait (reprise : US-12). Importer (barre du haut, état vide) est actif sur toute page de dossier.
- Suites : si la réponse au dernier PATCH se perd après l'écriture, tus voit l'envoi complet sans rappeler la fin et le média n'est pas créé (à couvrir avec US-12) ; bundle initial à 340 Ko gzip, déjà au-dessus des 250 Ko avant cette story (+8 Ko ici), découpage par route à prévoir.
- Tests : 37 tests d'API (création, refus, propriété entre comptes, reprise par HEAD, fin d'envoi, suffixes en série, en parallèle et avec `%` ou `_`, annulation, envoi terminé non annulable, Redis absent, liste paginée), 17 tests unitaires web (gestionnaire d'envois, débit et temps restant, messages), 6 parcours Playwright joués sur desktop et mobile (import, refus client et serveur, annulation, dépôt avec voile, pagination). Vérifié aussi sur une vraie pile locale (Postgres 16, Redis, S3 simulé par moto faute de Docker) : un fichier de 120 Mo envoyé en 3 morceaux et assemblé dans `originals`, médias `pending`, jobs en file dans Redis ; captures desktop et mobile, en clair et en sombre.

### US-11 — Uploader un dossier entier
- **Statut** : Fait · **Réf.** : F3 · **Dépend de** : US-08, US-10

**En tant que** propriétaire, **je veux** déposer un dossier complet depuis mon ordinateur **afin que** toute son arborescence soit recréée.

Critères d'acceptation :
- [x] Le dépôt d'un dossier (et le choix via `webkitdirectory`) transmet le chemin relatif de chaque fichier dans les métadonnées tus.
- [x] L'API crée les sous-dossiers manquants de façon idempotente (deux fichiers du même sous-dossier en parallèle ne créent pas de doublon).
- [x] Les fichiers cachés et système (`.DS_Store`, `Thumbs.db`, `desktop.ini`) sont ignorés.
- [x] Test E2E : un dossier de 3 niveaux et 20 fichiers est recréé à l'identique.

Notes de réalisation :
- Contrat (`packages/shared/src/upload.ts`) : métadonnée tus `relativePath`, chemin du fichier depuis le dossier déposé, nom compris (`Voyage/Japon/IMG_0001.jpg`, comme `webkitRelativePath`). `uploadMetadataSchema` la transforme en `directories` (`["Voyage", "Japon"]`), chaque niveau validé par les règles d'un nom de dossier, 32 niveaux au plus ; un chemin caché ou système est refusé (400).
- API : les sous-dossiers sont trouvés ou créés dès la création de l'envoi (`ensureFolderPath` dans `src/db/folders.ts` : `INSERT … ON CONFLICT DO NOTHING` sur `(parent_id, name)` puis lecture, niveau par niveau), et `upload_sessions` pointe sur le plus profond (chemin du fichier gardé dans `relative_path`, pour la reprise de US-12) ; le média y arrive à la fin de l'envoi. Un dossier du même nom déjà présent est réutilisé (fusion) et les fichiers qui s'y croisent prennent le suffixe « (1) ». Alternative écartée : créer les dossiers à la fin de chaque fichier (ils n'apparaîtraient qu'après le premier fichier fini, mais un import annulé ne laisserait pas de dossier vide). Conséquence : un import annulé ou en échec laisse ses sous-dossiers, vides.
- Ignorés : tout nom qui commence par un point (`.DS_Store`, `._IMG_0001.jpg`, `.git`), `Thumbs.db`, `ehthumbs.db`, `desktop.ini`, `$RECYCLE.BIN`, `System Volume Information`, `__MACOSX`, sans tenir compte de la casse (`isIgnoredUpload`, partagé). Côté web ils sont écartés sans message, et les dossiers cachés ne sont même pas parcourus ; côté API ils sont refusés.
- Web : le dépôt lit les dossiers par l'API des entrées (`webkitGetAsEntry`, lecture par lots jusqu'au lot vide, `features/uploads/dropped-files.ts`) ; un élément illisible (lien cassé, accès refusé) donne un toast. Sur desktop et tablette, Importer devient un bouton double : Importer (des fichiers, comme avant) et une flèche « Plus d'options d'import » qui propose « Des fichiers » et « Un dossier entier » (`webkitdirectory`). Pas de choix de dossier sur mobile : iOS ne le permet pas, et la story vise l'ordinateur. Le voile de dépôt reprend le texte de la maquette (« Photos, vidéos et dossiers entiers · arborescence conservée »).
- Panneau : chaque ligne montre le chemin (`Kyoto/IMG_4821.HEIC`, maquette D-Import) ; faute de place, ce sont les dossiers qui se raccourcissent, pas le nom du fichier. Les cartes des nouveaux sous-dossiers apparaissent dès que leur premier fichier commence à partir, et les grilles de médias ouvertes se rechargent à la fin de chaque fichier.
- Limite : les dossiers vides ne sont pas recréés (le sélecteur de dossier ne les voit pas ; à voir si le besoin se présente).
- Correctif en passant : Chrome annonce les MKV en `video/matroska`, qui était refusé depuis US-10 ; les alias `video/matroska`, `video/x-m4v` et `image/jpg` sont acceptés.
- Tests : 8 tests d'API (sous-dossiers créés et chemin matérialisé, 8 envois en parallèle sur le même sous-dossier, fusion avec un dossier existant, arbre de 3 niveaux, refus des chemins cachés ou invalides sans rien créer, dossier d'un autre compte, idempotence de `ensureFolderPath`), tests unitaires partagés et web (analyse du chemin, fichiers ignorés, parcours d'un dépôt par lots, chemins transmis au moteur, annonce des sous-dossiers), parcours Playwright desktop : un dossier `Voyage` de 3 niveaux, 20 photos et vidéos et 5 fichiers système choisi par « Un dossier entier », recréé à l'identique puis parcouru à l'écran. Un vrai dossier déposé ne se simule pas dans Playwright : le dépôt est couvert par les tests unitaires sur de fausses entrées. Création en parallèle vérifiée aussi sur un vrai Postgres 16 (5 fois 30 appels simultanés : un seul dossier par niveau).

### US-12 — Reprendre un upload interrompu
- **Statut** : Fait · **Réf.** : F3 · **Dépend de** : US-10

**En tant que** propriétaire, **je veux** que mes imports reprennent après une coupure **afin de** ne pas tout renvoyer.

Critères d'acceptation :
- [x] Coupure réseau pendant un envoi : reprise automatique au retour du réseau, sans renvoyer les octets déjà reçus.
- [x] Onglet fermé puis rouvert : la liste des envois inachevés est proposée et reprend quand l'utilisateur resélectionne les fichiers (empreinte tus stockée côté client).
- [x] `upload_sessions` garde l'association fichier tus → dossier cible ; les sessions abandonnées depuis plus de 7 jours sont nettoyées (job planifié).

Notes de réalisation :
- Coupure : hors ligne, les fichiers passent « En attente » et l'en-tête dit « Connexion perdue · reprise au retour du réseau » ; la file tus repart à l'événement `online`. Si tus abandonne (serveur ou tunnel injoignable, 502/503/504, ~20 s de tentatives), le moteur reprend le fichier lui-même (2 s, 5 s, 15 s, 30 s puis chaque minute, et tout de suite au retour du réseau) ; une erreur 500 ou un refus 4xx reste une erreur. Chaque reprise demande au serveur où il en est (HEAD) et n'envoie que la suite. Correctif : un HEAD répondu en 5xx faisait créer à tus un nouvel envoi depuis zéro ; il est maintenant traité comme une coupure.
- Côté serveur, un PATCH coupé garde les octets arrivés (y compris la part S3 en cours, gardée comme part incomplète) : le corps de la requête se termine proprement au lieu d'échouer (`endOnConnectionCut`). Vérifié sur une vraie pile (Postgres 16, Redis, S3 simulé par moto) : PATCH coupé à 25 Mio d'un fichier de 40 Mio, HEAD à 25 Mio, seuls les 15 Mio restants renvoyés, fichier identique dans `originals`.
- Dette de US-10 réglée : un HEAD sur un envoi complet dont le média n'existe pas (réponse au dernier PATCH perdue, ou fin d'envoi en échec) crée le média et son job (`createUploadedMedia` étant idempotent).
- Onglet fermé : l'id Uppy de chaque fichier est une clé stable (dossier, chemin ou nom, taille, date de modification), donc l'empreinte tus (URL d'envoi dans `localStorage`) est la même d'un onglet à l'autre. `prism.uploads.unfinished` garde à côté le nom du dossier cible et le fichier ; à la fermeture (`pagehide`) l'onglet les rend, et un onglet tué sans `pagehide` les rend au bout de 30 s sans nouvelles (pouls toutes les 10 s), pour ne pas proposer les fichiers qu'un autre onglet ouvert est en train d'envoyer. Au retour, le panneau (Sheet et pastille « Reprendre N » sur mobile) liste « N envois interrompus » avec Reprendre (sélecteur de fichiers ; « Choisir le dossier » en plus sur desktop pour un dossier entier), Oublier par fichier (le serveur jette les octets) et Plus tard. Les fichiers choisis sont rapprochés par nom, taille et date de modification et repartent dans leur dossier d'origine, au même chemin ; ceux qui ne correspondent à rien ne sont pas envoyés (toast). Le navigateur ne peut pas rouvrir un fichier sans que l'utilisateur le choisisse : c'est pour ça qu'il faut le resélectionner.
- Nettoyage : chaque requête sur un envoi rafraîchit `upload_sessions.updated_at`. Un job BullMQ planifié (`maintenance` / `purge-upload-sessions`, toutes les 6 h, consommé par l'API qui détient le stockage tus) supprime les envois `uploading` sans requête depuis 7 jours (part S3 multipart annulée, `.info` et `.part` effacés, puis la session) ; les sessions terminées ou annulées partent après le même délai (le média, lui, reste). Une erreur de stockage garde la session pour le passage suivant. Le web cesse de proposer un envoi après 7 jours (`ABANDONED_UPLOAD_AFTER_MS`, partagé). Alternative écartée : un minuteur dans l'API (plus simple mais sans file ni reprise après redémarrage), ou le job dans le worker (il n'a pas encore accès à la base ni au stockage tus). Vérifié avec Redis et S3 simulé : planificateur créé, envoi abandonné purgé (multipart annulé).
- Pas fait : le bouton Pause de la maquette mobile (non demandé par les critères) ; les sous-dossiers créés par un import de dossier abandonné restent, vides (comme en US-11).
- Tests : 11 tests d'API (octets gardés après une coupure puis reprise à l'offset, 409 sur un mauvais offset, média créé à la reprise après une réponse perdue, session rafraîchie et pas par un autre compte, purge : abandonné, récent gardé, terminés et annulés, octets déjà partis, panne du stockage), tests unitaires web (clé d'envoi, mémoire des envois, coupure et retour du réseau, onglet suivant, autre onglet vivant, reprise par resélection, Oublier, annulation d'un fichier en attente, erreurs passagères), 4 parcours Playwright (desktop et mobile) : coupure puis retour du réseau sans octet renvoyé, serveur injoignable plus longtemps que les tentatives de tus, onglet rouvert et fichiers resélectionnés (dont un sans rapport), Oublier. Vérifié aussi dans un vrai navigateur sur la vraie pile : fichier de 300 Mo, page rechargée en plein envoi, reprise à 64 Mo après resélection ; captures desktop et mobile, en clair et en sombre.

---

## V1 : traitements

### US-13 — Traiter les photos
- **Statut** : Fait · **Réf.** : F7 · **Dépend de** : US-10

**En tant que** propriétaire, **je veux** que mes photos soient préparées automatiquement **afin que** la galerie soit rapide à parcourir.

Critères d'acceptation :
- [x] Worker BullMQ : lecture EXIF (date de prise de vue, GPS, appareil, orientation), stockées dans `media`.
- [x] Dérivés sharp avec orientation corrigée : miniature 400 px WebP, aperçu 2048 px AVIF + WebP, enregistrés dans `media_variants` sous `derived/{media_id}/{kind}`.
- [x] Blurhash calculé et stocké ; HEIC converti (vérifier le support libheif de sharp et documenter).
- [x] `taken_at` = EXIF, sinon date de modification envoyée par le client, sinon date d'upload.
- [x] Jobs idempotents, 3 tentatives avec backoff exponentiel, statut `erreur` + message en cas d'échec définitif.
- [x] Tests sur un jeu de fixtures (JPEG avec rotation, HEIC, PNG sans EXIF).

Notes de réalisation :
- Le worker lit la base : le schéma Drizzle, le client et les migrations passent de `apps/api` au paquet `packages/db` (`@prism/db`, prévu en US-03) ; les requêtes métier restent dans chaque app. Alternative : importer le schéma depuis l'API, plus court mais qui lierait le worker à toute l'API.
- Nouvelle colonne `media.original_key` (clé de l'original, = id tus), posée par l'API : le nom de la clé est celui envoyé, alors que `filename` peut avoir reçu un suffixe « (1) ». Les médias déjà importés sont repris par une migration de données (`drizzle-kit generate --custom`) depuis leur session d'envoi, sinon depuis le nom du fichier ; trois migrations en tout (colonne, données, NOT NULL).
- Point ouvert de US-03 tranché : deux variantes `preview_avif` et `preview_webp` (la valeur `preview` de l'enum disparaît), la clé primaire `(media_id, kind)` reste. Clés S3 : `{media_id}/{kind}` dans le bucket `derived` (`thumb`, `preview_avif`, `preview_webp`).
- Tailles : miniature WebP à 400 px sur le côté court (les tuiles sont carrées), plafonnée à 1200 px sur le côté long pour un panorama ; aperçus à 2048 px sur le côté long ; jamais agrandis. Les dérivés ne gardent aucune métadonnée (ni EXIF ni GPS, utile pour les partages) et sont convertis en sRGB. Blurhash 4×3 (3×4 en portrait), calculé sur l'image redressée.
- EXIF : lu par exifr sur le bloc EXIF que sharp extrait, le même pour JPEG, PNG, WebP et HEIC (exifr seul échouait sur nos HEIC). `media.exif` garde une sélection (appareil, objectif, ouverture, vitesse, ISO, focale, flash, date, orientation) ; GPS ignoré en 0,0. Date : `DateTimeOriginal`, sinon `CreateDate`, avec les fractions de seconde ; avec son décalage (`OffsetTimeOriginal`) elle est exacte, sans, elle est lue dans le fuseau `PHOTO_TIMEZONE` (Europe/Paris par défaut, nouvelle variable). Date absente, impossible ou dans le futur : `taken_at` garde ce que l'upload a posé (date de modification envoyée par le client, sinon date d'upload).
- HEIC : les binaires précompilés de sharp 0.35 lisent le HEIF en AV1 (AVIF) mais pas en HEVC (libde265 absent, pour des raisons de brevets) : « Support for this compression format has not been built in: HEVC ». Le worker décode donc le HEIC avec heic-decode (libheif 1.23 compilé en WebAssembly, LGPL-3.0), qui applique lui-même la rotation HEIF ; ~0,5 s pour 1 Mpx, calcul synchrone (bloque l'événement le temps du décodage). Si sharp tourne un jour sur une libvips système compilée avec libde265, elle est utilisée d'office (`SHARP_DECODES_HEIC`). Alternative : image Docker du worker avec libvips + libde265.
- Échecs : 3 tentatives (5 s puis 10 s), le média reste `processing` entre deux ; au dernier essai, `error` avec un message en français (« Cette photo n'a pas pu être lue… », « Le fichier d'origine est introuvable… », « Le traitement de cette photo a échoué après plusieurs essais. »). Un fichier illisible (pas une image, JPEG tronqué) passe en erreur dès le premier essai (`UnrecoverableError`) : réessayer relirait les mêmes octets. L'original n'est jamais modifié.
- Reprise : au démarrage puis toutes les 5 minutes, le worker remet en file les photos `pending` ou `processing` de plus d'une minute (Redis absent à la fin d'un envoi, job perdu) ; l'id de job étant l'id du média, une photo déjà en file n'est pas ajoutée deux fois. Les vidéos restent `pending` jusqu'à US-14.
- Pas fait ici : l'affichage des miniatures et du blurhash dans la grille (US-16), les statuts en direct et le bouton « Relancer » (US-15 : un job échoué reste 7 jours dans Redis avec le même id, il faudra le retirer avant de relancer), `GET /media/:id` (US-17/18).
- Tests : fixtures générées par `apps/worker/fixtures/make-fixtures.py` (JPEG 3000×2000 en orientation 6 avec GPS et décalage horaire, HEIC 1200×900 sans décalage, PNG sans EXIF). 36 tests du worker : tailles, fuseaux, dates EXIF, lecture EXIF (JPEG, HEIC, bloc abîmé), redressement vérifié au pixel, variantes sans métadonnées, blurhash, fichier illisible ou tronqué, job complet sur PGlite (lignes, clés, sha256, date gardée sans EXIF), idempotence, vidéo laissée, média supprimé, 3 tentatives puis erreur, relance après erreur, reprise des photos en attente ; test de la migration de reprise des clés. Vérifié aussi sur une vraie pile (Postgres 16, Redis, S3 simulé par moto) : 5 photos envoyées par tus (dont une Redis coupé, reprise par le balayage), toutes `ready` avec leurs 3 variantes, une photo 24 Mpx traitée, JPEG tronqué en erreur au premier essai, original supprimé en erreur après 3 essais (5 s, 10 s).

### US-14 — Traiter les vidéos
- **Statut** : Fait · **Réf.** : F6, F7 · **Dépend de** : US-13

**En tant que** propriétaire, **je veux** que mes vidéos soient converties en plusieurs qualités **afin de** les regarder partout, même avec une connexion faible.

Critères d'acceptation :
- [x] ffprobe : durée, résolution, codec, date de création ; image poster + miniature WebP.
- [x] Transcodage HLS H.264 + AAC en segments fMP4 pour chaque palier 360p / 720p / 1080p inférieur ou égal à la source (jamais d'upscale), 720p (ou le plus haut disponible s'il est plus bas) en premier.
- [x] Playlist maître mise à jour à chaque palier terminé : la vidéo est lisible dès le premier palier prêt.
- [x] Variante « original » : la source servie telle quelle si elle est en H.264/AAC MP4, sinon remux ou transcodage à la résolution source.
- [x] NVENC utilisé si disponible (détection au démarrage du worker), sinon libx264 ; concurrence vidéo limitée à 1 job.
- [x] La progression du transcodage (%) est publiée pour l'UI.

Notes de réalisation :
- Files : les vidéos ont leur propre file BullMQ `video`, consommée une à la fois (concurrence 1 du worker et `setGlobalConcurrency(1)`, valable aussi avec plusieurs workers) ; les photos restent sur `media` et n'attendent jamais derrière une conversion. L'API choisit la file selon le type ; le balayage des 5 minutes reprend aussi les vidéos (dont celles laissées `pending` avant cette story). Alternative écartée : un verrou dans la file commune (une vidéo en attente y bloquerait une place de photo).
- ffprobe : durée, taille affichée (rotation des téléphones appliquée : une vidéo portrait est plus haute que large), codecs vidéo et audio, cadence, débit, HDR, date (`com.apple.quicktime.creationdate` avec son décalage, sinon `creation_time` en UTC ; dates nulles de QuickTime ou d'Unix et dates futures ignorées), position GPS ISO 6709 (iPhone, Android), marque et modèle. Codec, cadence, débit et appareil vont dans `media.exif` pour le panneau d'infos (US-18). Poster WebP 2048 px sur le grand côté, miniature WebP comme les photos et blurhash, tirés d'une image redressée à 1 s (ou au tiers d'un clip court). Un fichier que ffprobe ne lit pas passe en erreur tout de suite (« Cette vidéo n'a pas pu être lue… »).
- Paliers : mesurés sur le petit côté (une vidéo portrait 1080 × 1920 a son palier 1080p), faits seulement si la source est au moins aussi grande. Ordre : 720p (ou le plus haut palier atteint), puis l'original s'il est seulement copié (quelques secondes), puis les autres paliers du plus petit au plus grand, puis l'original s'il faut le transcoder. Une source sous 360p n'a que l'original. libx264 `veryfast`, qualité constante (CRF 23/22/21) plafonnée à 1 / 3,5 / 7 Mbit/s (× 1,5 au-delà de 30 i/s), cadence plafonnée à 60 i/s, image clé toutes les 2 s alignée sur tous les paliers, segments fMP4 de 4 s, AAC 96 ou 128 kbit/s stéréo, métadonnées (GPS) retirées. Les sources HDR (HLG des iPhone, PQ) sont ramenées en SDR (zscale + tonemap Hable) ; sans zscale, simple conversion 8 bits.
- Playlist maître `{mediaId}/hls_master`, réécrite après chaque palier (720p en tête, puis l'ordre de fabrication) avec `BANDWIDTH` mesuré sur les segments, `CODECS` lu dans l'en-tête H.264 et `RESOLUTION`. Chaque rendu est sous `{mediaId}/{kind}/` (`index.m3u8`, `init.mp4`, segments), la playlist envoyée en dernier. Les URI sont relatives : servir ces fichiers par URL signées demandera de réécrire les playlists côté API (US-19).
- Statut : la vidéo reste `processing` jusqu'au dernier palier puis passe `ready` ; elle est lisible dès que la ligne `hls_master` existe (champ `playable` de la progression). Interprétation retenue pour ne pas afficher « prête » une vidéo dont un palier peut encore échouer.
- Original : nouveau type `hls_original` (migration `0006`), un rendu HLS de plus dans la maîtresse pour le menu qualité « Original » d'US-19. Source en H.264 8 bits 4:2:0 + AAC sans rotation : images copiées telles quelles (MP4 : identique ; MOV, MKV : remux) ; son non AAC (PCM, Opus…) : image copiée, son converti ; sinon (HEVC, 10 bits, HDR, rotation, VP9…) : transcodé à la taille de la source en CRF 19. Un original copié a des segments calés sur les images clés de la source : passer sur « Original » peut prendre jusqu'à un intervalle d'images clés de la source. Le fichier d'origine lui-même reste lisible par URL signée (US-19 pour « lecture de l'original si le navigateur le lit »).
- NVENC : `VIDEO_ENCODER=auto` (défaut) fait au démarrage un encodage d'une image en `h264_nvenc` ; s'il réussit (carte et pilote présents), tout passe sur la carte (preset p5, VBR à qualité constante), sinon libx264. `h264_nvenc` ou `libx264` forcent le choix. Nouvelles variables `FFMPEG_PATH`, `FFPROBE_PATH`, `VIDEO_ENCODER`. Décodage et redimensionnement restent sur le CPU. Sans ffmpeg, le worker démarre quand même pour les photos.
- Progression : `job.updateProgress({ percent, current, playable })` (contrat `mediaProgressSchema`, au plus une fois par seconde, chaque palier pesé par son coût) ; l'événement SSE `media.progress` est ajouté au contrat, son relais par l'API est US-15.
- Reprise : un nouvel essai relit la maîtresse et ne refait pas les paliers déjà listés. À l'arrêt du worker (déploiement, `Ctrl+C`), ffmpeg est arrêté et le job remis en attente sans compter d'essai.
- CI : installation de ffmpeg (apt) pour les tests du worker, qui fabriquent leurs vidéos à la volée (pas de fichier binaire dans le dépôt).
- Tests : 40 nouveaux tests du worker (paliers, ffprobe, playlists, arguments ffmpeg, encodage réel, image redressée, job complet : ordre de la maîtresse, progression, reprise après échec, idempotence, vidéo illisible, messages, arrêt) et l'aiguillage vers la file `video` côté API. Vérifié aussi sur une vraie pile (Postgres 16, Redis, S3 simulé par moto) : 4 vidéos (HEVC portrait avec date et GPS, H.264 1080p copié, HEVC 1440p de 40 s) traitées par le worker lancé pour de vrai, arrêt pendant un palier puis reprise sans refaire les paliers finis, et lecture par hls.js dans Chromium de chaque maîtresse avec passage de 360p à l'original.
- Suites : relais SSE de la progression et des statuts (US-15) ; réécriture des playlists avec URL signées et lecteur (US-19) ; ffmpeg dans l'image Docker du worker et accès GPU (US-20) ; une vidéo déjà `ready` n'est pas reconvertie si la chaîne change (il faudrait effacer ses variantes).

### US-15 — Suivre les traitements en direct
- **Statut** : Fait · **Réf.** : F7 · **Dépend de** : US-13

**En tant que** propriétaire, **je veux** voir où en est chaque média **afin de** savoir quand il est prêt ou s'il a échoué.

Critères d'acceptation :
- [x] `GET /events` (SSE) relaie les événements du worker (en attente, en cours avec %, prêt, erreur) pour l'utilisateur connecté uniquement ; reconnexion automatique côté client.
- [x] Badge de statut sur chaque vignette, mis à jour sans recharger ; la vignette se révèle en fondu quand elle est prête.
- [x] Panneau global « Traitements » : nombre en cours, liste des erreurs avec bouton « Relancer » (`POST /media/:id/retry`).

Notes de réalisation :
- Relais : l'API écoute les événements BullMQ des files `media` et `video` (`QueueEvents` : en file, démarré, progression, terminé, échoué) et relit le statut en base pour chacun, puis le publie au seul propriétaire du média (`EventHub` en mémoire, un par processus API). Le statut envoyé est donc toujours celui de la base : un essai raté qui sera retenté reste « en cours », le dernier passe « erreur » avec son message. Les événements d'un même média sont traités dans l'ordre. Le worker n'a pas changé de rôle (hypothèse de la spec « SSE relayant les événements BullMQ ») ; alternative écartée : un canal Redis pub/sub alimenté par le worker, qui aurait dupliqué ce que BullMQ publie déjà.
- Flux `GET /events` : derrière la session, `retry: 3000`, un commentaire toutes les 25 s (Cloudflare coupe à 100 s sans données) qui revérifie aussi la session (le flux se ferme après une déconnexion), en-tête `X-Accel-Buffering: no`. Pas de rejeu : à la reconnexion, le front recharge ce qu'il affiche. À l'arrêt de l'API, les flux se ferment pour ne pas bloquer l'arrêt.
- Reconnexion : l'`EventSource` du navigateur relance seul après une coupure réseau ; quand il abandonne (réponse en erreur, API qui redémarre derrière le proxy), le client le rouvre après 1 s, 2 s, 4 s… jusqu'à 30 s, et tout de suite au retour du réseau (`features/processing/server-events.ts`).
- Front : un statut est appliqué tout de suite dans la grille de son dossier ; un média prêt fait recharger sa grille (blurhash, taille, date lue par le worker) ; une grille qui ne connaît pas le média (import depuis un autre onglet) est rechargée ; les rechargements d'une rafale sont groupés (500 ms). La progression est gardée à part (`progressStore`) pour ne redessiner que la vignette et la ligne du panneau concernées.
- Vignettes : en attente, en cours (avec le %), échec (message en infobulle et pour les lecteurs d'écran, bouton « Relancer ») ; prête, la vignette montre son blurhash en fondu de 300 ms avec son nom, en attendant les miniatures d'US-16. Le badge « Prêt » n'est plus affiché sur chaque vignette prête, comme dans les maquettes.
- Progression des photos : le worker en publie aussi (0, 20, 85 %) pour qu'une grosse photo HEIC ne reste pas sans chiffre ; les vidéos gardent leur progression par palier (US-14).
- Panneau « Traitements » : bouton de la barre du haut (point accent tant que des médias attendent ou tournent, point rouge s'il ne reste que des échecs, nom accessible « Traitements : 3 en cours, 1 échec »), popover en verre sur desktop et tablette, Sheet sur mobile. `GET /media/processing` donne les compteurs, les 20 premiers médias en cours puis en file (avec la progression lue sur le job, pour une page ouverte en cours de route) et les 50 derniers échecs, avec le nom du dossier (lien vers lui). Index partiel `media_owner_id_unfinished_idx` (migration `0007`) pour que cette lecture ne parcoure que les médias non prêts. « Tout est prêt » quand il n'y a rien.
- Relancer : `POST /media/:id/retry` repasse un média en erreur à « en attente » (409 s'il ne l'est pas, 404 pour un autre compte), retire le job échoué gardé 7 jours puis remet le média en file avec 3 nouveaux essais. Sans Redis, le média reste en attente et le balayage du worker le reprend sous 5 minutes. Optimiste côté front : la ligne passe en file et la vignette « En attente » tout de suite, toast si le serveur refuse.
- Tests : 20 tests d'API (flux SSE réel lu par morceaux, isolement entre comptes, battement et fin de session, relais en base, ordre des événements, panneau, relance), 1 test worker, 18 tests web (client SSE et reprise, application des événements, libellés), 6 parcours Playwright desktop et mobile (l'`EventSource` y est simulé, Playwright ne pouvant garder une réponse ouverte). Vérifié aussi sur une vraie pile (API, Postgres 16, Redis, flux SSE réel dans Chromium via le proxy Vite) avec un worker simulé sans S3 (MinIO non téléchargeable ici) : vignettes et panneau mis à jour en direct, échec puis « Relancer » jusqu'à « prête », desktop et mobile, clair et sombre.
- Suites : miniatures et durée sur les vignettes (US-16) ; plusieurs instances d'API reçoivent chacune tous les événements des files, ce qui convient au déploiement prévu (US-20).

---

## V1 : consultation

### US-16 — Parcourir la grille de miniatures
- **Statut** : Fait · **Réf.** : F4 · **Dépend de** : US-13

**En tant que** propriétaire, **je veux** une grille fluide de mes médias **afin de** parcourir des milliers de photos sans attendre.

Critères d'acceptation :
- [x] `GET /folders/:id/media?cursor=&sort=` paginé par curseur (taken_at ou nom), renvoyant des URL signées (15 min) pour les miniatures.
- [x] Grille virtualisée TanStack Virtual, colonnes adaptatives selon la largeur, chargement de la page suivante à l'approche de la fin.
- [x] Placeholder blurhash puis fondu vers la miniature ; icône et durée sur les vidéos.
- [x] Tri par date de prise de vue (défaut) ou par nom, mémorisé par dossier.
- [x] Défilement à 60 fps avec 10 000 éléments (vérifié avec le seed et le profiler, résultat noté dans la PR).
- [x] Navigation au clavier dans la grille (flèches, Entrée pour ouvrir).

Notes de réalisation :
- API : `?sort=date|name` (date par défaut, plus récents d'abord ; nom de A à Z), `limit` 120 côté web. Le curseur (base64url d'un JSON) porte son ordre : un curseur de l'autre tri est refusé (400). Tri par nom « naturel » (IMG_2 avant IMG_10, casse et accents ignorés) par une colonne générée `media.name_key` = `media_name_key(filename)`, fonction SQL IMMUTABLE créée par une migration custom (0008), puis colonne et index `(folder_id, name_key, id)` générés (0009). Vérifié sur PostgreSQL 16 : index utilisé, 0,2 ms par page de 120 sur 10 000 médias. Alternative : clé calculée en TypeScript à l'insertion, deux implémentations à tenir.
- URL signées : `thumbUrl` ajouté au contrat `mediaSchema`, null tant que la miniature n'existe pas (une vidéo en cours de transcodage a déjà la sienne). Signature SigV4 hors ligne (`@aws-sdk/s3-request-presigner`) avec une date arrondie à la fenêtre de 5 min (`SIGNED_URL_WINDOW_S`) et 15 min de validité : une même miniature garde la même URL 5 min, donc le cache du navigateur sert (en-tête `response-cache-control: private, max-age=600, immutable`), et une URL reçue vaut au moins 10 min. Nouvelle variable `S3_PUBLIC_ENDPOINT` (adresse de S3 vue du navigateur, la signature couvre l'hôte ; vide = `S3_ENDPOINT`), à régler en prod (US-20). Une miniature qui ne charge plus d'une page vieille de plus de 9 min relance le chargement de la grille, une fois.
- Grille : `useWindowVirtualizer` (la page défile, pas un conteneur), par rangées ; 3 colonnes 3 px sous 600 px, puis une colonne par tranche de 112 px jusqu'à 8, écart 6 px. La grille prend tout de suite la hauteur du dossier (`mediaCount`), les tuiles pas encore chargées sont des carrés teintés fixes ; la page suivante est demandée à 6 rangées de la fin de ce qui est chargé. Accessibilité : `role="list"` + `listitem` avec `aria-setsize` / `aria-posinset`.
- Tuile : lien vers `?media=<id>` (adresse que lira la visionneuse, US-17 : en attendant, Entrée et clic changent l'adresse sans rien ouvrir). Blurhash décodé en 24 × 24 (cache), miniature en fondu 300 ms puis blurhash retiré ; une miniature déjà vue réapparaît sans fondu. Vidéo : pastille lecture + durée (DM Mono), durée dite en toutes lettres aux lecteurs d'écran. Statuts US-15 inchangés sans miniature ; sur une miniature, pastille de statut sur l'image assombrie. Le fondu « devenu prêt » (US-15) ne joue plus qu'au changement de statut, pas à chaque défilement.
- Tri : SegmentedControl Verre (Radix RadioGroup, pastille qui glisse) dans l'en-tête sur desktop comme la maquette, à côté de « Photos et vidéos » sur mobile (absent des maquettes mobiles). Mémorisé par dossier dans `localStorage` `prism.media.sort` (seuls les choix « Nom »), donc par appareil. Alternative : colonne en base, partagée entre appareils.
- Clavier : une tuile dans l'ordre de tabulation ; flèches, Début / Fin, Page préc. / suiv. ; la rangée de la tuile active reste dessinée hors écran (le focus n'est jamais perdu au défilement).
- Fluidité (Playwright, build de production, Chromium sans GPU sur 4 vCPU, `e2e/grid-performance.spec.ts`, lancé à la demande avec `PRISM_PERF=1`) : 10 000 médias, défilement rapide continu (3 000 px/s pendant 10 s) à 58,5 images/s sur 1 280 × 720 (8 images manquées sur 600) et 60 images/s sans perte sur mobile (Pixel 7) ; 128 tuiles dans le DOM sur desktop, 51 sur mobile. Sans les miniatures, 59,8 images/s sur desktop : l'écart restant vient du décodage et de la composition logicielle des images, sans GPU. En saut de barre de défilement (24 000 px/s), 27 images/s sur desktop et 46 sur mobile. À refaire sur une vraie machine : `pnpm db:seed --grid 10000 --email <compte>` puis le profiler du navigateur.
- Seed : `pnpm db:seed --grid <n> --email <compte>` crée « Grille de démo » (n médias prêts, une vidéo sur douze, 24 miniatures PNG partagées envoyées dans le bucket derived). Vérifié sur une vraie pile (PostgreSQL 16, API, S3 remplacé par un petit serveur qui sert les miniatures) en 1 440 px clair et sombre, 900 px et mobile.
- Pas fait ici : couvertures des cartes de dossier (miniature d'un média du dossier, à prévoir avec la visionneuse ou une petite US), sélection (US-21), visionneuse (US-17).

### US-17 — Visionneuse plein écran
- **Statut** : Fait · **Réf.** : F5 · **Dépend de** : US-16

**En tant que** propriétaire, **je veux** ouvrir un média en plein écran et passer au suivant **afin de** regarder mes photos confortablement.

Critères d'acceptation :
- [x] Ouverture animée depuis la vignette (transition partagée Motion), fermeture par Échap, bouton ou swipe vers le bas.
- [x] Précédent / suivant par flèches clavier, boutons et swipe horizontal ; ordre identique à la grille.
- [x] Aperçu AVIF/WebP chargé avec la miniature en attendant ; préchargement des médias voisins (±2).
- [x] L'URL reflète le média ouvert (`/f/:folderId/m/:mediaId`), partageable et compatible avec le bouton retour.

Notes de réalisation :
- API : `GET /media/:id?sort=date|name` renvoie le média, son EXIF et sa position, ses images en URL signées (`thumb`, `preview_avif`, `preview_webp`, `poster` ; les playlists HLS sont pour US-19) et `siblings` : rang dans le dossier, total, et 4 médias de chaque côté (les plus proches d'abord), avec les mêmes conditions que le curseur de la grille, donc le même ordre, égalités comprises. 404 pour un média d'un autre compte, 400 pour un tri inconnu.
- Adresse : `/f/:folderId/m/:mediaId`, la racine en `/f/root/m/:id`. La visionneuse s'ouvre par-dessus la page du dossier, qui reste montée : la grille garde son défilement. Ouverte depuis la grille, elle ajoute une entrée d'historique, et passer d'un média à l'autre la remplace : Retour ferme, Suivant rouvre le dernier média vu. Ouverte par un lien, la fermer mène au dossier.
- Transition partagée : faite avec `animate()` de Motion en FLIP (déplacement, échelle et `clip-path` aux coins de la tuile, du carré recadré à la photo entière), pas avec `layoutId`, qui aurait mis un nœud de projection Motion sur chaque tuile de la grille virtualisée. À la fermeture, la grille défile jusqu'au média affiché, l'image rentre dans sa tuile et le focus y revient. Sans tuile à l'écran, la visionneuse apparaît et disparaît en fondu. Avec `prefers-reduced-motion`, rien ne grandit ni ne glisse.
- Navigation : les médias précédent et suivant sont posés à un écran de distance, prêts pour le swipe. Flèches du clavier (chaque appui compte, même pendant un glissement), boutons sur tablette et desktop, pellicule sur desktop (4 médias de chaque côté). Swipe horizontal au-delà d'un cinquième de la largeur ou d'un geste vif, swipe vers le bas au-delà d'un sixième de la hauteur pour fermer, au doigt comme à la souris. Au premier et au dernier média, l'image résiste.
- Chargement : blurhash et miniature (déjà en cache depuis la grille) à la taille de la photo, puis l'aperçu en fondu de 150 ms, en AVIF si le navigateur le lit (testé une fois), sinon en WebP. Les détails et aperçus des deux médias de chaque côté sont chargés d'avance. Un média qui change de statut pendant qu'il est ouvert est rechargé (SSE).
- Barre en verre sombre : Fermer, nom du fichier, « 5 / 86 · 2 décembre 2026 ». La barre, les flèches et la pellicule s'effacent après 2 s sans mouvement (pas pendant un survol ou un focus) ; un tap les fait revenir sur mobile.
- Vidéo : poster et pastille « Vidéo · durée », la lecture arrive avec US-19. Un média pas encore traité affiche son nom et son statut ; un média introuvable, un message et « Retour au dossier ».
- La visionneuse est chargée à part (13,5 Ko gzip), dès qu'un dossier a des médias. Le bundle initial dépasse déjà le budget de 250 Ko gzip (296,6 Ko avant cette story, 299,5 Ko après) : dette à traiter dans une story à part.
- Pas fait ici : les actions de la barre de la maquette (Télécharger, Infos et zoom en US-18, Partager en US-25, Corbeille en US-23 ; Favori n'est pas dans la spec), les points de position de la maquette mobile (la position est dans la barre).

### US-18 — Zoom, infos et téléchargement
- **Statut** : À faire · **Réf.** : F5 · **Dépend de** : US-17

**En tant que** propriétaire, **je veux** zoomer, voir les infos d'une photo et récupérer l'original **afin d'**en profiter pleinement.

Critères d'acceptation :
- [ ] Zoom molette, double-clic / double-tap et pinch, déplacement quand l'image est zoomée ; l'original est chargé au-delà de 100 %.
- [ ] Panneau d'infos (touche `I`) : date, appareil, dimensions, taille, lieu (coordonnées) si présent.
- [ ] Bouton « Télécharger l'original » via URL signée avec le nom de fichier d'origine.

### US-19 — Lire une vidéo en choisissant la qualité
- **Statut** : À faire · **Réf.** : F6 · **Dépend de** : US-14, US-17

**En tant que** propriétaire, **je veux** lire mes vidéos et choisir leur résolution **afin de** m'adapter à ma connexion.

Critères d'acceptation :
- [ ] Lecteur Vidstack dans la visionneuse, alimenté par la playlist maître HLS ; lecture native HLS sur Safari iOS.
- [ ] Menu qualité : Auto + paliers disponibles (360p, 720p, 1080p, Original) ; changement sans revenir au début.
- [ ] Segments servis par URL signées (playlists réécrites par l'API ou clés signées par segment ; choix documenté dans la PR).
- [ ] Si les paliers ne sont pas encore prêts : message « en cours de préparation » avec progression, ou lecture de l'original si le navigateur le lit.
- [ ] Contrôles clavier (espace, flèches ±5 s, `F` plein écran, `M` muet).

### US-20 — Déployer sur le PC perso
- **Statut** : À faire · **Réf.** : Socle · **Dépend de** : US-19

**En tant que** propriétaire, **je veux** l'app accessible en ligne depuis mon PC **afin de** l'utiliser au quotidien.

Critères d'acceptation :
- [ ] `docker-compose.prod.yml` avec images construites (multi-stage), worker avec accès GPU optionnel, redémarrage automatique.
- [ ] Cloudflare Tunnel documenté (cloudflared en service compose) ; HTTPS de bout en bout, URL signées valides via le domaine public.
- [ ] Sauvegarde quotidienne : dump PostgreSQL + synchro du bucket des originaux vers un second disque ou un stockage distant ; procédure de restauration testée et documentée.
- [ ] Tests E2E Playwright des 5 parcours V1 de la spec passant en CI.

---

## V2 : organisation et partage

### US-21 — Sélectionner plusieurs éléments
- **Statut** : À faire · **Réf.** : F8 · **Dépend de** : US-16

**En tant que** propriétaire, **je veux** sélectionner plusieurs médias et dossiers **afin d'**agir sur eux en une fois.

Critères d'acceptation :
- [ ] Sélection par case au survol, Ctrl/Cmd + clic, Maj + clic (plage), rectangle à la souris, appui long sur mobile ; `Ctrl+A` et Échap.
- [ ] Barre d'actions contextuelle avec le nombre d'éléments sélectionnés.
- [ ] La sélection survit au défilement virtualisé.

### US-22 — Déplacer par glisser-déposer
- **Statut** : À faire · **Réf.** : F8 · **Dépend de** : US-21

**En tant que** propriétaire, **je veux** déplacer des éléments vers un autre dossier en les faisant glisser **afin de** réorganiser rapidement.

Critères d'acceptation :
- [ ] Glisser la sélection vers un dossier de la grille ou un niveau du fil d'Ariane ; action « Déplacer vers… » avec sélecteur de dossier.
- [ ] `POST /media/move` et `POST /folders/:id/move` : un dossier ne peut pas être déplacé dans lui-même ou un descendant ; paths mis à jour en transaction ; conflits de nom suffixés.
- [ ] Toast « Annuler » pendant 10 s qui restaure l'état précédent.

### US-23 — Supprimer vers la corbeille et restaurer
- **Statut** : À faire · **Réf.** : F9 · **Dépend de** : US-21

**En tant que** propriétaire, **je veux** que les éléments supprimés passent par une corbeille **afin de** pouvoir revenir sur une erreur.

Critères d'acceptation :
- [ ] Suppression douce (`deleted_at`) des médias et dossiers (avec leur contenu) ; ils disparaissent de la grille et des comptes.
- [ ] Page Corbeille listant les éléments avec leur emplacement d'origine et la date de purge.
- [ ] Restauration à l'emplacement d'origine, recréé s'il n'existe plus ; suppression définitive manuelle avec confirmation.

### US-24 — Purger la corbeille automatiquement
- **Statut** : À faire · **Réf.** : F9 · **Dépend de** : US-23

**En tant que** propriétaire, **je veux** que la corbeille se vide seule après 30 jours **afin de** libérer de l'espace sans y penser.

Critères d'acceptation :
- [ ] Job planifié quotidien qui supprime définitivement les éléments en corbeille depuis plus de 30 jours, originaux et dérivés S3 compris.
- [ ] Purge idempotente et journalisée ; test avec horloge simulée.

### US-25 — Créer un lien de partage
- **Statut** : À faire · **Réf.** : F10 · **Dépend de** : US-07

**En tant que** propriétaire, **je veux** générer un lien vers un dossier **afin de** le montrer à quelqu'un sans compte.

Critères d'acceptation :
- [ ] Table `share_links` (token aléatoire 32 octets, folder_id, expires_at, password_hash optionnel, revoked_at).
- [ ] Dialog : expiration (24 h, 7 j, 30 j, jamais), mot de passe optionnel, copie du lien en un clic.
- [ ] Liste des liens actifs d'un dossier avec révocation immédiate.

### US-26 — Consulter un dossier partagé
- **Statut** : À faire · **Réf.** : F10 · **Dépend de** : US-25, US-17

**En tant que** visiteur, **je veux** ouvrir un lien de partage **afin de** voir les photos et vidéos qu'on m'a partagées.

Critères d'acceptation :
- [ ] Route publique `/s/:token` : grille, sous-dossiers et visionneuse en lecture seule, sans aucune action de modification.
- [ ] Accès limité au dossier partagé et ses descendants (test d'évasion vers le parent) ; lien expiré ou révoqué : page explicite.
- [ ] Mot de passe demandé si défini, avec limitation des tentatives.

---

## V3 : exploration

### US-27 — Vue timeline
- **Statut** : À faire · **Réf.** : F11 · **Dépend de** : US-16

**En tant que** propriétaire, **je veux** voir tous mes médias par date **afin de** retrouver un moment sans connaître son dossier.

Critères d'acceptation :
- [ ] Vue « Timeline » tous dossiers confondus, groupée par mois avec en-têtes collants, virtualisée.
- [ ] Barre de défilement rapide par année / mois.
- [ ] Depuis la visionneuse, lien « Ouvrir dans le dossier ».

### US-28 — Carte des photos
- **Statut** : À faire · **Réf.** : F12 · **Dépend de** : US-13

**En tant que** propriétaire, **je veux** voir mes photos géolocalisées sur une carte **afin de** les retrouver par lieu.

Critères d'acceptation :
- [ ] Carte MapLibre avec tuiles gratuites, clusters avec compteur et miniature.
- [ ] Clic sur un cluster : zoom ou grille des médias de la zone ; ouverture dans la visionneuse.
- [ ] Endpoint renvoyant les points par bounding box.

### US-29 — Rechercher par date et lieu
- **Statut** : À faire · **Réf.** : F13 · **Dépend de** : US-27

**En tant que** propriétaire, **je veux** filtrer mes médias par période et par lieu **afin de** trouver vite une photo précise.

Critères d'acceptation :
- [ ] Filtre par plage de dates (sélecteur + préréglages : ce mois-ci, l'an dernier…).
- [ ] Géocodage inverse hors ligne (ville, pays) calculé par le worker et stocké ; recherche par nom de lieu avec suggestions.
- [ ] Résultats dans la grille virtualisée, filtres reflétés dans l'URL.

### US-30 — Détecter les doublons
- **Statut** : À faire · **Réf.** : F14 · **Dépend de** : US-13

**En tant que** propriétaire, **je veux** repérer les doublons **afin de** faire le ménage.

Critères d'acceptation :
- [ ] SHA-256 calculé à l'upload ; doublons exacts signalés dès l'import (option « ignorer »).
- [ ] Hash perceptuel calculé par le worker ; groupes de photos similaires au-delà d'un seuil réglable.
- [ ] Écran de revue côte à côte : garder l'un, mettre les autres à la corbeille.
