# SegmentedControl

Choix exclusif entre 2 à 5 options courtes, avec une pastille qui glisse vers l'option choisie.

- Variante par défaut sur les surfaces de l'app : tri Date / Nom, vue Dossiers / Timeline.
- `--glass` sur une photo ou une vidéo : qualité vidéo dans le lecteur mobile, filtres sur la carte.

Structure : `.vr-seg[role=radiogroup] > .vr-seg__thumb + button[role=radio][aria-checked]`. La pastille est positionnée en JS (largeur et `translateX` du bouton actif), transition 300 ms, désactivée avec `prefers-reduced-motion`.

Au-delà de 5 options, utiliser un `Menu`. Correspondance shadcn/ui : `ToggleGroup type="single"` restylé.
