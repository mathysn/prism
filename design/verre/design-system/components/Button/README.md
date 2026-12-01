# Button

Bouton d'action : une seule action principale par écran, le reste en secondaire ou fantôme.

**Variantes** (`vr-btn` + modificateur) :
- `--primary` : l'action principale de l'écran (Importer, Créer, Enregistrer). Dégradé `accent-hi` → `accent`, texte `on-accent`, lueur `shadow-accent`.
- `--secondary` : actions courantes (Nouveau dossier, Partager). Remplissage `tint-1` + liseré `glass-line`.
- `--ghost` : action d'annulation ou tertiaire, texte `muted`.
- `--danger` : envoyer à la corbeille. `--danger-solid` : uniquement pour la suppression définitive, dans un dialogue de confirmation.
- `--glass` : posé sur une photo ou dans la visionneuse (`glass-dark`, flou `blur-md`).

**Tailles** : `--sm` 32 px (barres d'outils denses), défaut 38 px, `--lg` 46 px (mobile, écran de connexion). `--icon` rend le bouton carré, `--round` en cercle (visionneuse, mobile).

**États** : survol, `:active` (léger enfoncement), `aria-disabled`, chargement avec `vr-spin` et un libellé au participe (« Création… »).

À fournir : libellé court à l'infinitif ou nom d'action, icône Lucide 16 px à gauche, raccourci en `vr-kbd` sur desktop seulement. Un bouton icône a toujours un `aria-label` et une infobulle.

Correspondance shadcn/ui : `<Button variant="default|secondary|ghost|destructive">`, ajouter la variante `glass`.
