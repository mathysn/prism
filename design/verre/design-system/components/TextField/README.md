# TextField

Champ de saisie avec libellé, aide et état d'erreur. Le libellé est toujours visible au-dessus.

- `.vr-field` > `.vr-field__label` + `.vr-input` (input et icônes) + `.vr-field__hint`.
- Focus : fond `surface`, liseré `accent` et halo `accent-ring` de 4 px.
- Erreur : ajouter `.is-error` sur `.vr-field` ; le message remplace l'aide et dit comment corriger (« Un dossier « Tokyo » existe déjà ici. »).
- `.vr-input--search` : recherche en pilule avec raccourci `⌘K` (desktop).
- `.vr-input--glass` : champ posé sur une photo (écran de partage public).

Validation au moment de l'envoi ou à la perte de focus, jamais à chaque frappe. Correspondance shadcn/ui : `Input` + `Label` + `FormMessage`.
