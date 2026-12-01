# UploadPanel

Panneau d'import flottant en bas à droite (desktop) ou en `Sheet` (mobile) tant qu'un envoi est en cours.

- En-tête : anneau de progression globale, nombre de fichiers, débit et temps restant en `mono`, bouton réduire.
- Lignes `vr-upfile` : miniature locale, chemin relatif (imports de dossiers), % et barre, annulation par fichier. États `is-error` (« Format refusé », « Trop volumineux ») et `is-done`.
- Réduit : seulement l'anneau et « 17 / 40 ». Les envois interrompus réapparaissent au retour avec « Reprendre ».
