# Viewer

Visionneuse plein écran, toujours sur fond `viewer-bg`, chrome en verre sombre qui s'efface après 2 s d'inactivité.

- Barre haute `vr-viewer__bar` : retour, nom du fichier, position « 12 / 248 » et date en `mono`, actions (Favori, Partager, Télécharger l'original, Infos `I`, Plus).
- Flèches `vr-viewer__nav` sur les côtés (clavier ← →, swipe sur mobile).
- Pellicule `vr-strip` en bas, zoom `vr-zoom` en bas à droite (molette, double-clic, pinch).
- Ouverture : transition partagée depuis la vignette (Motion `layoutId`), 300 ms. Fermeture : Échap, bouton, ou swipe vers le bas sur mobile.
