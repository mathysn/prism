# VideoPlayer

Contrôles du lecteur vidéo (Vidstack) dans la visionneuse : barre en verre sombre, sélecteur de qualité en menu.

- Barre de lecture `vr-scrub` : tampon `--buf`, position `--v`, poignée blanche.
- `vr-quality` ouvre un `Menu --dark` : Auto (avec le palier en cours), paliers disponibles, Original avec sa taille. Changer de qualité ne revient pas au début.
- Paliers pas encore prêts : badge `--run` « Préparation 40 % » à la place du bouton, lecture de l'original si le navigateur le lit.
- Clavier : espace, ← → ±5 s, `F` plein écran, `M` muet. Sur mobile, la qualité s'ouvre en `Sheet`.
