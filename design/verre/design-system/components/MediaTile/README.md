# MediaTile

Vignette carrée d'un média dans la grille virtualisée.

États :
- **Repos** : miniature, coins `radius-lg`. Vidéo : pastille de durée `vr-tile__dur` en bas à droite.
- **Survol / focus** : dégradé en haut et case de sélection `vr-tile__tick`.
- **Mode sélection** (au moins un élément sélectionné) : `aria-pressed="false"` affiche toutes les cases.
- **Sélectionnée** : `aria-pressed="true"`, l'image rétrécit à 92 % dans un cadre `accent`.
- **Traitement** : `vr-tile__state` avec `vr-spin` et le %. **En attente** : `--pending` (blurhash flouté). **Erreur** : `--error` + bouton Relancer.

Interactions : clic ouvre la visionneuse (hors mode sélection), Ctrl/Cmd + clic et Maj + clic sélectionnent, appui long sur mobile entre en mode sélection. Grille : 6 à 8 colonnes desktop, 3 colonnes mobile, écart 4 à 6 px.
