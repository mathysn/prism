# Breadcrumb

Fil d'Ariane cliquable du dossier courant.

- Chaque niveau est un lien ; le dernier est `aria-current="page"` en gras.
- Trop long (mobile, chemins profonds) : garder la racine et le courant, remplacer le milieu par un bouton `more` qui ouvre un `Menu` des niveaux masqués.
- Chaque niveau est une cible de dépôt pendant un glisser-déposer : `.is-drop`.
