# Toast

Notification éphémère en verre sombre, en bas à gauche sur desktop, au-dessus de la `TabBar` sur mobile.

- Succès avec annulation : texte au passé qui nomme l'objet, bouton « Annuler » en `accent-on-dark`, minuteur de 10 s (`vr-toast__timer`).
- Erreur `--err` : ce qui a échoué et pourquoi, sur deux lignes.
- 4 s par défaut, 10 s avec une action ; empilement max 3. Correspondance shadcn/ui : `Sonner`.
