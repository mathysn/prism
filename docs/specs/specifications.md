# Spécifications — Prism

Version du 1er décembre 2026. Version éditable : https://claude.ai/artifact/Ncf2bodPg83wfR2fV4RHQP

## Contexte et objectifs

L'application est une galerie photos et vidéos personnelle, organisée d'abord en dossiers et sous-dossiers, accessible en ligne depuis n'importe quel appareil. Elle se veut plus simple que Google Photos et se distingue d'Immich et PhotoPrism, centrés sur la timeline, par son organisation en arborescence et une UX très soignée.

Le projet a deux objectifs :

- **Usage quotidien** : remplacer Google Photos pour stocker, parcourir et regarder ses médias, y compris des vidéos lues dans la résolution choisie (360p à original).
- **Portfolio** : servir de projet phare, avec un code TypeScript strict, propre, typé et découpé par app et package.

Contraintes : développeur solo étudiant, budget minimal, hébergement sur un PC perso sous Docker exposé via Cloudflare Tunnel.

**Critères de succès de la V1** (proposés) :

1. Importer un dossier de 1 000 photos et 20 vidéos par glisser-déposer, arborescence conservée, avec reprise après coupure.
2. Parcourir un dossier de 5 000 médias sans saccade (60 fps au défilement) sur desktop et mobile.
3. Lire une vidéo 4K en 720p sur une connexion 4G sans mise en mémoire tampon prolongée.

## Utilisateurs cibles et cas d'usage

La V1 vise un seul propriétaire, avec un compte par personne si des proches l'utilisent plus tard. Les visiteurs sans compte n'arrivent qu'en V2, via les liens de partage.

| Profil | Version | Ce qu'il fait |
| --- | --- | --- |
| Propriétaire | V1 | Importe, organise en dossiers, consulte et regarde ses photos et vidéos |
| Proche avec compte | V1 (hypothèse) | Même usage, sur sa propre arborescence, sans voir celle des autres |
| Visiteur par lien | V2 | Consulte un dossier partagé jusqu'à l'expiration du lien |
| Recruteur / visiteur portfolio | Transverse | Lit le code sur GitHub et teste une démo publique |

**Parcours principaux de la V1**

1. Se connecter, arriver sur la racine de ses dossiers.
2. Glisser un dossier entier depuis l'ordinateur : l'arborescence est recréée, l'upload reprend après une coupure, chaque fichier affiche son statut (envoi, traitement, prêt).
3. Naviguer dans les sous-dossiers via la grille et le fil d'Ariane.
4. Ouvrir une photo en plein écran, passer à la suivante au clavier ou au swipe, zoomer.
5. Lancer une vidéo et changer de qualité (360p, 720p, 1080p, original) pendant la lecture.

## Périmètre fonctionnel

La V1 couvre le cycle importer → traiter → parcourir → regarder. La V2 ajoute l'organisation et le partage, la V3 l'exploration. Les identifiants F1 à F14 sont repris dans les user stories (`docs/specs/user-stories.md`).

### V1 : MVP

| ID | Fonction | Critères d'acceptation |
| --- | --- | --- |
| F1 | Authentification | Connexion email + mot de passe via Better Auth, session par cookie httpOnly, déconnexion. Pas d'inscription publique (création de compte par invitation ou en ligne de commande). |
| F2 | Arborescence de dossiers | Créer, renommer, naviguer, profondeur illimitée. Fil d'Ariane cliquable. Nom unique au sein d'un même parent. L'URL reflète le dossier courant (lien direct possible). |
| F3 | Upload reprenable | Glisser-déposer de fichiers et de dossiers entiers, arborescence recréée. Protocole tus, reprise après coupure réseau ou fermeture d'onglet. Progression globale et par fichier. Formats : JPEG, PNG, WebP, HEIC, GIF, MP4, MOV, MKV. Taille max par fichier : 10 Go. |
| F4 | Grille de miniatures | Grille virtualisée (TanStack Virtual), chargement paresseux, placeholder blurhash visible avant l'image. Sous-dossiers affichés avant les médias. Tri par date de prise de vue (défaut) ou par nom. |
| F5 | Visionneuse plein écran | Navigation clavier (← → Échap) et swipe mobile, zoom molette / pinch, préchargement des médias voisins, affichage des infos EXIF (date, appareil, lieu). Téléchargement de l'original. |
| F6 | Lecture vidéo HLS | Lecteur Vidstack, variantes 360p / 720p / 1080p / original selon la résolution source (pas d'upscale), mode auto + sélecteur manuel. Lecture possible dès que la première variante est prête. |
| F7 | Traitements en arrière-plan | Statuts : en attente, en cours, prêt, erreur. Visibles sur chaque vignette et dans un panneau global, mis à jour sans recharger la page. Bouton « Relancer » en cas d'erreur. |

### V2 : organisation et partage

| ID | Fonction | Critères d'acceptation |
| --- | --- | --- |
| F8 | Déplacer, renommer, sélection multiple | Sélection par clic + Maj / Ctrl et au rectangle, déplacement par glisser-déposer vers un dossier ou le fil d'Ariane, annulation possible. |
| F9 | Corbeille | Suppression douce, restauration à l'emplacement d'origine, purge automatique après 30 jours. |
| F10 | Liens de partage | Lien vers un dossier (et ses sous-dossiers), expiration au choix (24 h, 7 j, 30 j, jamais), révocable, mot de passe optionnel, lecture seule. |

### V3 : exploration

| ID | Fonction | Critères d'acceptation |
| --- | --- | --- |
| F11 | Vue timeline | Tous les médias regroupés par mois, en complément des dossiers. |
| F12 | Carte | Médias géolocalisés sur une carte (MapLibre + tuiles gratuites), regroupés par clusters. |
| F13 | Recherche date / lieu | Filtre par plage de dates et par lieu (géocodage inverse hors ligne). |
| F14 | Doublons | Détection par hash exact (SHA-256) puis similarité visuelle (hash perceptuel), avec écran de revue. |

### Hors périmètre

- Retouche d'image, filtres, création de montages.
- Reconnaissance faciale et recherche par contenu (IA).
- Synchronisation automatique depuis le téléphone (app native ou sauvegarde en tâche de fond).
- Albums transverses aux dossiers.
- Collaboration en écriture sur un même dossier.

## Exigences non fonctionnelles

| Domaine | Exigence |
| --- | --- |
| Fluidité | Défilement de la grille à 60 fps avec 10 000 éléments ; transitions Motion ≤ 300 ms ; respect de `prefers-reduced-motion`. |
| Performance | Premier affichage de la grille < 1,5 s sur 4G ; miniature disponible < 10 s après la fin d'un upload photo ; bundle JS initial < 250 Ko gzip. |
| Mobile | Responsive dès 360 px de large, gestes tactiles (swipe, pinch), PWA installable (manifest + icône), sans mode hors ligne en V1. |
| Sécurité | Fichiers servis uniquement via URL signées S3 à durée courte (15 min), jamais en transit par l'API ; contrôle d'appartenance sur chaque requête ; limitation de débit sur la connexion ; HTTPS de bout en bout via Cloudflare Tunnel. |
| Données | Originaux jamais modifiés ni recompressés ; dérivés régénérables à partir des originaux ; sauvegarde quotidienne de PostgreSQL et du bucket des originaux vers un second support. |
| Fiabilité | Jobs du worker idempotents avec 3 tentatives et backoff ; un échec de transcodage n'empêche pas l'accès à l'original. |
| Accessibilité | Navigation complète au clavier, focus visible, contraste WCAG AA, libellés ARIA sur les contrôles. |
| Qualité de code | TypeScript strict partout, schémas Zod partagés, ESLint + Prettier, Vitest sur la logique métier, Playwright sur les 5 parcours V1, CI GitHub Actions. |
| Coût | 0 € de licence ; hébergement sur PC perso ; stockage objet externe facultatif (R2 : 10 Go gratuits, sorties gratuites). |
| Navigateurs | Deux dernières versions de Chrome, Firefox, Safari (desktop et iOS) et Edge. |

## Architecture technique

Six services tournent en Docker Compose sur le PC perso, exposés via Cloudflare Tunnel, dans un monorepo pnpm (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`). L'upload passe par l'API (tus) puis S3 ; la lecture des médias va directement du navigateur à S3 via des URL signées.

```
                 lecture directe des médias par URL signée
        ┌──────────────────────────────────────────────────────┐
        │                                                      ▼
┌────────────────┐  HTTPS  ┌────────────────┐   tus   ┌────────────────┐
│ Navigateur SPA │ ──────▶ │      API       │ ──────▶ │  Stockage S3   │
│ React, Vite,   │         │ Hono, Better   │         │  MinIO ou R2   │
│ Uppy, Vidstack │         │ Auth, tus      │         └────────────────┘
└────────────────┘         └────────────────┘                 ▲ lit, écrit
                            │            │ ajoute les jobs     │
                            ▼            ▼                     │
                   ┌────────────┐  ┌────────────────┐  ┌──────────────┐
                   │ PostgreSQL │  │ Redis + BullMQ │─▶│    Worker    │
                   └────────────┘  └────────────────┘  │ sharp, ffmpeg│
                          ▲                             └──────────────┘
                          └──────── met à jour les statuts ──────┘
```

Un upload terminé crée une ligne `media` en statut « en attente » et un job BullMQ ; le worker produit les dérivés, les écrit dans S3 et passe le statut à « prêt ».

### Pipeline de traitement

1. **Photo** : lecture EXIF (date, GPS, appareil) → miniature 400 px WebP → aperçu 2048 px AVIF + WebP → blurhash. HEIC : sharp précompilé ne décode pas le HEVC (libde265 absent), le worker passe par libheif compilé en WebAssembly (heic-decode).
2. **Vidéo** : ffprobe (durée, résolution, codec, date) → image d'aperçu + miniature → transcodage HLS par paliers ≤ résolution source, 720p en premier pour rendre la vidéo lisible au plus tôt → playlist maître.
3. **Erreur** : 3 tentatives avec backoff, puis statut « erreur » et message visible dans l'UI.

### Modèle de données

| Table | Colonnes principales | Notes |
| --- | --- | --- |
| users, sessions | Gérées par Better Auth | — |
| folders | id, owner_id, parent_id, name, path, created_at, updated_at | Unique (parent_id, name) ; index sur path pour les sous-arbres |
| media | id, owner_id, folder_id, type (photo / video), filename, size_bytes, mime, original_key, sha256, width, height, duration_s, taken_at, exif (jsonb), lat, lng, blurhash, status, error, created_at | Index (folder_id, taken_at) pour la grille |
| media_variants | media_id, kind (thumb, preview_avif, preview_webp, poster, hls_360p, hls_720p, hls_1080p, hls_original, hls_master), s3_key, mime, width, height, size_bytes | Clé primaire (media_id, kind) |
| upload_sessions | tus_id, owner_id, folder_id, relative_path, status | Rattache chaque fichier tus à son dossier cible et recrée l'arborescence |

### Clés S3

- Originaux : `originals/{owner_id}/{media_id}/{nom_fichier}`
- Dérivés : `derived/{media_id}/{kind}/…`, supprimables et régénérables à tout moment.
- Les clés ne dépendent pas des dossiers : renommer ou déplacer un dossier ne touche que PostgreSQL.

### API (aperçu)

| Méthode | Route | Rôle |
| --- | --- | --- |
| POST | /auth/sign-in/email, /auth/sign-out | Connexion (5 essais par minute et par IP), déconnexion (Better Auth) |
| GET | /me | Utilisateur connecté |
| GET | /folders/:id | Dossier, fil d'Ariane, sous-dossiers |
| POST / PATCH | /folders, /folders/:id | Créer, renommer |
| GET | /folders/:id/media?cursor= | Médias paginés par curseur |
| GET | /media/:id | Détail, EXIF, variantes avec URL signées |
| POST | /uploads (tus) | Upload reprenable, métadonnées : dossier cible + chemin relatif |
| GET | /events (SSE) | Statuts et progression des traitements en temps réel, pour l'utilisateur connecté |
| GET | /media/processing | Panneau « Traitements » : compteurs, médias en cours et en file, échecs |
| POST | /media/:id/retry | Relancer un média en erreur |

## Hypothèses retenues

Choix appliqués tant qu'ils ne sont pas tranchés autrement ; chacun est réversible.

| Sujet | Hypothèse | Alternative |
| --- | --- | --- |
| Framework API | Hono : léger, typé de bout en bout, client RPC typé pour le front | Fastify, plus mature, écosystème de plugins plus large |
| Comptes | Multi-utilisateur dans le modèle (owner_id partout), un seul compte au départ, pas d'inscription publique | Mono-utilisateur strict |
| Stockage prod | MinIO sur le PC perso ; R2 seulement si le disque local ne suffit pas | R2 pour les originaux, dérivés en local |
| Variantes vidéo | Toutes les variantes ≤ résolution source ; « original » servi tel quel si le navigateur le lit, sinon remux | 720p + original seulement |
| Codec vidéo | H.264 + AAC en segments fMP4, compatible Safari iOS | HEVC/AV1, plus compacts, compatibilité partielle |
| Photos | Miniature 400 px WebP, aperçu 2048 px AVIF + WebP, blurhash en base | Une seule taille d'aperçu |
| Date de tri | EXIF, sinon date de modification du fichier, sinon date d'upload | Date d'upload uniquement |
| Statut temps réel | Server-Sent Events relayant les événements BullMQ | Polling toutes les 3 s |
| Conflits de nom | Suffixe automatique « (1) », « (2) » | Demander à chaque conflit |
| Arborescence en base | parent_id + path matérialisé, mis à jour en transaction | ltree PostgreSQL |

## Questions ouvertes

Les trois premières changent l'architecture.

- [ ] Hono ou Fastify : on part sur Hono.
- [ ] Un seul utilisateur ou des comptes pour des proches dès la V1 ?
- [ ] Volume de départ à importer (nombre de fichiers, Go) ? Décide entre disque local et R2.
- [ ] Quel GPU sur le PC d'hébergement (NVENC ou non) ?
- [ ] Le PC reste-t-il allumé en permanence ? Sinon, mode dégradé ?
- [ ] Démo publique pour le portfolio (compte en lecture seule, données fictives) ?
- [ ] Import depuis Google Photos (Takeout) : V1, plus tard ou jamais ?
- [ ] Photos Live / Motion Photos : gérer ou ignorer ?
- [ ] Supprimer un dossier non vide en V1, avant la corbeille : interdit ou définitif avec confirmation ?
- [x] Thème : suivi du système, avec un choix Système / Clair / Sombre dans le menu du compte (US-06).
