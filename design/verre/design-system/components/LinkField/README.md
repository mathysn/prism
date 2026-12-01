# LinkField

Champ de lien copiable, utilisé dans le dialogue de partage.

`.vr-link` : URL en `mono` tronquée + bouton Copier. Après copie, le bouton affiche « Copié » avec une coche pendant 2 s. Dans le dialogue : expiration en `SegmentedControl` (24 h, 7 jours, 30 jours, Jamais), mot de passe optionnel en `Switch`, puis le lien. La liste des liens actifs permet de révoquer immédiatement.
