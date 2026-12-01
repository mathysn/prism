---
name: prism-us
description: Réaliser une user story du projet Prism à partir de son numéro (/prism-us 12) : lit docs/specs/user-stories.md, code, teste, met à jour le statut et commit.
---

# /prism-us <num> — réaliser une user story

Usage : `/prism-us 12`, `/prism-us US-12`, ou `/prism-us 12 14` pour enchaîner plusieurs stories dans l'ordre donné. Sans argument : propose la prochaine story `À faire` dont toutes les dépendances sont `Fait`.

Réponds en français. Le code, les noms de fichiers et les identifiants restent en anglais.

## 1. Charger le contexte

1. Lis `docs/specs/user-stories.md`. S'il n'existe pas, arrête-toi et demande à l'utilisateur de l'ajouter au dépôt.
2. Trouve la section `### US-NN` (numéro sur 2 chiffres). Introuvable : liste les IDs disponibles et arrête-toi.
3. Lis `CLAUDE.md`, puis dans `docs/specs/specifications.md` la partie liée à la **Réf.** de la story (F1 à F14 ou socle).
4. Si la story touche l'interface : lis `design/verre/design-system/README.md`, le guide `design/verre/design-system/components/<Nom>/README.md` de chaque composant concerné, et la maquette correspondante dans `design/verre/maquettes/` (`D-` desktop, `M-` mobile, `S-` états).
5. Vérifie les **dépendances** dans le tableau de vue d'ensemble. Si l'une n'est pas `Fait`, dis laquelle et demande s'il faut la réaliser d'abord ou continuer quand même. Ne passe pas outre sans réponse.
6. Si la story est déjà `Fait`, demande s'il s'agit de la reprendre.

## 2. Préparer

1. Vérifie que l'arbre git est propre ; sinon, demande quoi faire des changements en cours.
2. Crée la branche `us/NN-<slug-du-titre>` depuis la branche principale à jour.
3. Passe le statut de la story à `En cours` (dans sa section et dans le tableau).
4. Explore le code existant concerné, puis annonce un plan court : fichiers à créer ou modifier par app/package, et comment chaque critère d'acceptation sera vérifié. Ne demande pas de validation du plan sauf si un critère est ambigu au point de changer l'architecture.

## 3. Implémenter

Suis les conventions de `CLAUDE.md` (TypeScript strict, schémas Zod dans `packages/shared`, Drizzle avec migrations générées, URL signées, jobs idempotents, charte Verre via les tokens). En résumé :

- Aucun `any` ni `@ts-ignore` ; erreurs typées.
- Contrats front/back uniquement dans `packages/shared`.
- Contrôle d'appartenance (`owner_id`) sur chaque requête API.
- UI : tokens Verre seulement (pas de couleur en dur), composants shadcn/ui restylés selon les guides, responsive dès 360 px, navigable au clavier, mouvement coupé avec `prefers-reduced-motion`.
- Solutions simples et gratuites ; quand un choix d'architecture se pose, retiens la reco et note l'alternative en une ligne dans le compte rendu.
- Reste dans le périmètre de la story : ce qui relève d'une autre US est noté, pas codé.

Si un critère est ambigu, choisis l'interprétation la plus raisonnable et note-la (étape 5).

## 4. Vérifier

1. Écris les tests : unitaires Vitest pour la logique métier et les routes API ; Playwright quand la story ajoute ou modifie un parcours UI.
2. Lance `pnpm lint`, `pnpm typecheck` et les tests des packages touchés. Corrige jusqu'à ce que tout passe ; en cas d'échec, relance seulement ce qui a échoué.
3. Pour une story UI, lance l'app et vérifie le parcours dans le navigateur (desktop et largeur mobile, thèmes clair et sombre) si l'outillage le permet, en le comparant à la maquette.
4. Reprends chaque critère d'acceptation un par un et note la preuve : test, fichier, ou vérification manuelle. Un critère non satisfait empêche de passer la story à `Fait`.

## 5. Clore

1. Dans `docs/specs/user-stories.md` : coche les critères satisfaits, passe le statut à `Fait` (section et tableau), et ajoute sous la story un bloc `Notes de réalisation :` seulement s'il y a des interprétations, écarts ou suites à signaler.
2. Commit en Conventional Commits : `feat(us-NN): <titre court>` (ou `chore`, `fix` selon la nature), corps listant les critères couverts.
3. Ne pousse pas et n'ouvre pas de PR sauf demande explicite ; propose-le en une ligne.
4. Compte rendu final, court :
   - ce qui a été fait ;
   - tableau critère → preuve ;
   - décisions prises et alternative en une ligne ;
   - suites éventuelles (nouvelles US ou dettes) ;
   - prochaine story disponible selon les dépendances.

Avec plusieurs numéros, enchaîne les étapes 1 à 5 pour chaque story, un commit par story, sur une branche par story créée depuis la précédente si elles dépendent l'une de l'autre.
