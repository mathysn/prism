Verre est l'interface de **Prism** (prismjpg.com) : une app de photos et vidéos personnelles rangées en dossiers. Les photos sont le contenu, l'interface se pose dessus comme une vitre. Palette Prism, direction Azur (gris froids, accent bleu azur, dégradé cyan vers cobalt, reflet nacré cyan, rose, lilas et beurre), police DM Sans, contrôles translucides avec flou d'arrière-plan.

## Principes

1. **Les photos d'abord.** L'interface reste neutre (gris légèrement bleutés) pour que la couleur vienne des images. Un seul accent, `accent` (bleu azur, dégradé cyan vers cobalt), réservé à l'action principale, à la sélection et au focus. Ses aplats importants passent en dégradé doux `--accent-grad` (`accent-grad-1` → `accent-grad-3`). Le reflet nacré `--holo` (`holo-1` à `holo-4`) est la signature de Prism : logo, et halo très atténué en haut des écrans, jamais derrière du texte.
2. **Le verre là où il y a de l'image.** Ce qui se pose sur des photos (barre de sélection, visionneuse, lecteur, toasts) utilise `glass-dark`. Ce qui flotte au-dessus de l'app (barre du haut, menus, panneau d'import, sheets) utilise `glass-fill`. Les surfaces de travail calmes (barre latérale, dialogues, réglages) restent opaques en `surface`.
3. **Dossiers d'abord.** Les sous-dossiers passent avant les médias, avec une couverture plein cadre ; c'est ce qui distingue l'app d'une simple timeline.
4. **Rapide au clavier, confortable au pouce.** Chaque action fréquente a un raccourci affiché en `vr-kbd` sur desktop ; sur mobile les cibles font au moins 44 px et les menus deviennent des sheets.

## Contenu et ton

- Français, tutoiement, phrases courtes. Les boutons nomment l'action : « Importer », « Nouveau dossier », « Mettre à la corbeille », jamais « OK » ou « Valider ».
- Les confirmations disent ce qui s'est passé et sur quoi : « 3 éléments déplacés vers “Nara” », avec « Annuler ».
- Les erreurs disent quoi et comment corriger : « Un dossier “Tokyo” existe déjà ici. », « Format refusé : seuls JPEG, PNG, WebP, HEIC, GIF, MP4, MOV et MKV sont acceptés. »
- Nombres à la française : « 4,1 Mo/s », « 1 204 photos », espace fine avant « % ». Dates en toutes lettres (« vendredi 14 mars 2025 »), heures en 24 h.
- Pas d'emoji dans l'interface. Sentence case partout, capitales seulement pour le style `overline`.

## Couleurs

- Fond d'app `bg`, surfaces opaques `surface`, zones en retrait `surface-2`. Texte `fg` ; secondaire `muted` (4,5:1 sur ces trois fonds dans les deux thèmes).
- Contrôles teintés (bouton secondaire, champ, puce) : `tint-1`, survol `tint-2`, liseré intérieur `glass-line`.
- Dégradés : `--accent-grad` (160deg) sur le bouton principal, les cases cochées, les interrupteurs, la coche des vignettes sélectionnées, les barres et anneaux de progression et le bouton Importer mobile ; version horizontale `--accent-grad-h` pour les barres. Toujours avec un reflet blanc de 1 px en haut (`inset 0 1px 0 rgba(255,255,255,.35)`) pour l'effet verre. Les surfaces, textes et bordures restent en aplats.
- Reflet nacré : `--holo`, quatre taches radiales floues. Sur le logo en pleine intensité, en halo à 25 % d'opacité et 60 px de flou en haut à droite des écrans de l'app.
- Accent : `accent` pour remplir, `on-accent` dessus. Élément actif discret : `accent-soft` + `accent-text` + `accent-line`. Sur verre sombre, utiliser `accent-on-dark`.
- Statuts, toujours avec un mot ou une icône : `success` (Prêt), `warning` (En attente, Expire bientôt), `danger` (Échec, suppression), chacun avec ses variantes `-soft` et `-line`.
- La visionneuse est toujours sur `viewer-bg`, quel que soit le thème.
- Focus clavier : contour plein 2 px `focus`, décalé de 2 px, sur tout élément interactif.

## Typographie

- **DM Sans** (Google Fonts, poids 400 à 700, axe optique) pour tout le texte ; **DM Mono** (400, 500) pour les données : durées, débits, résolutions, tailles, EXIF, raccourcis.
- Échelle : `display` 32 (titre de dossier desktop), `title-1` 24, `title-2` 20 (mois de la timeline), `title-3` 16 (dialogues), `body` 14 (15 sur mobile), `label` 13 semi-gras (boutons, menus), `small` 13, `caption` 12, `overline` 11 en capitales espacées.
- Titres en 700 avec un interlettrage légèrement négatif. Chiffres alignés en colonnes avec `font-variant-numeric: tabular-nums`.

## Espacement, rayons, ombres, flou

- Grille de 4 px : `space-1` à `space-12`. Marges latérales `space-6` desktop, `space-4` mobile. Écart entre sections (dossiers puis médias) `space-8`.
- Rayons : `radius-xs` badges, `radius-sm` menus et puces, `radius-md` boutons et champs, `radius-lg` vignettes et barres flottantes, `radius-xl` couvertures de dossiers, `radius-2xl` dialogues et sheets, `radius-full` recherche et avatars.
- Ombres : `shadow-md` sur les couvertures et panneaux opaques, `shadow-lg` sur tout ce qui flotte, `shadow-accent` sous le bouton principal.
- Flou : `blur-sm` pastilles sur photo, `blur-md` boutons en verre, `blur-lg` barres, menus et panneaux. Toujours avec `saturate(1.5)`.

## Mouvement

- Durées : 150 ms (survol, menus), 200 ms (fondus de vignettes, barre de sélection), 300 ms (visionneuse, sélecteur segmenté, sheets). Courbe `cubic-bezier(.3,.7,.2,1)`.
- Ouverture de la visionneuse en transition partagée depuis la vignette (Motion `layoutId`).
- Tout mouvement est coupé avec `prefers-reduced-motion`.

## Mise en page

- **Desktop ≥ 1024 px** : barre latérale 248 px, barre du haut en verre de 60 px, grille de dossiers 6 colonnes puis grille de médias 6 à 8 colonnes (écart 6 px).
- **Tablette 768–1023 px** : barre latérale réduite en rail d'icônes de 64 px, 4 colonnes de dossiers, 5 de médias.
- **Mobile < 768 px** (dès 360 px) : barre du haut de 52 px avec titre et retour, `TabBar` en bas avec le bouton Importer central, 2 colonnes de dossiers, 3 de médias (écart 3 px), menus en `Sheet`.

## Iconographie

- **Lucide** (`lucide-react`), trait 2 px, coins arrondis, 16 px dans les contrôles, 20 px dans les barres mobiles, 22 px dans la `TabBar`. Les icônes prennent `currentColor`.
- Icônes de référence : `upload` Importer, `folder-plus` Nouveau dossier, `share-2` Partager, `link` lien de partage, `trash-2` Corbeille, `move`/`folder-input` Déplacer, `info` Infos, `download` Original, `layers` Doublons, `clock` Timeline, `map` Carte.
- Marque : « Prism » en DM Sans 700 à côté d'un carré arrondi rempli du reflet nacré `--holo` avec un liseré blanc, et l'icône `triangle` de Lucide en blanc avec une ombre douce (`vr-brand__mark`). À remplacer quand un vrai logo existera.

## Composants

Feuille `components/bundle.css` (préfixe `vr-`), à porter en composants React + Tailwind + shadcn/ui. Chaque composant a sa page avec ses états et sa correspondance shadcn/ui.

- **Actions** : Button.
- **Saisie** : TextField, SegmentedControl, Checkbox, Switch.
- **Statut** : Badge, Chip, Progress, Skeleton.
- **Navigation** : TopBar, Sidebar, Breadcrumb, TabBar.
- **Médias** : FolderCard, MediaTile, SelectionBar, Viewer, VideoPlayer, InfoPanel.
- **Surfaces** : Menu, Dialog, Sheet, LinkField.
- **Retours** : Toast, UploadPanel, Tooltip, EmptyState, DropZone.
- **Exploration** : TimelineHeader, MapCluster.

Les dégradés `vr-ph-1` à `vr-ph-8` ne servent qu'aux maquettes, à la place des vraies miniatures.

## Accessibilité

- Contraste du texte 4,5:1 minimum sur ses fonds dans les deux thèmes ; 3:1 pour les contours de contrôles, icônes et anneau de focus.
- Sur le verre, garder un voile assez opaque (`glass-fill` 66 %, `glass-dark` 55 à 60 %) pour que le texte reste lisible quelle que soit la photo dessous.
- Toute icône seule a un `aria-label` et une infobulle ; les statuts ont toujours un mot ; la grille se parcourt aux flèches, Entrée ouvre.
