# Progress

Progression d'un import ou d'un traitement.

- `.vr-progress` linéaire, valeur via `--v` (pourcentage), `--indeterminate` quand la durée est inconnue, `--err` quand l'envoi a échoué.
- `.vr-ring` circulaire (40 px) pour le résumé du panneau d'import et le bouton Importer réduit ; valeur via `--v` (0–100) et le % en `mono`.

Accompagner d'un libellé chiffré (« 12 / 40 », « 4,1 Mo/s ») pour l'accessibilité. Correspondance shadcn/ui : `Progress`.
