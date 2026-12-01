# Dialog

Dialogue modal pour une saisie courte ou une confirmation : créer ou renommer un dossier, partager, supprimer définitivement.

- Voile `scrim` avec un flou de 6 px, panneau `surface` `radius-2xl`, largeur max 440 px.
- En-tête : pastille d'icône (`--danger` pour une suppression), titre `title-3`, contexte en `muted` (où le dossier sera créé).
- Actions à droite : fantôme puis principal. Entrée valide, Échap annule. Pour une suppression définitive, le bouton est `--danger-solid` et nomme l'action (« Supprimer 3 éléments »).
- Mobile : devient une `Sheet` plein largeur avec le champ en haut.

Correspondance shadcn/ui : `Dialog` / `AlertDialog`.
