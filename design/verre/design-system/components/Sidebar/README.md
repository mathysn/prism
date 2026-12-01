# Sidebar

Barre latérale desktop (≥ 1024 px) : vues globales, arborescence des dossiers, utilitaires et espace disque.

- `.vr-nav` : ligne de 36 px, indentation par niveau via `--lvl`, flèche `vr-nav__caret` (`.is-open` tournée), compteur en `mono-sm`.
- Dossier courant : `aria-current="page"` (fond `accent-soft`).
- Cible de glisser-déposer : `.is-drop` (contour `accent` 2 px) pendant le survol d'une sélection.
- Largeur 248 px ; repliable en rail de 64 px (icônes seules) entre 768 et 1024 px. Absente sur mobile, remplacée par la `TabBar`.
