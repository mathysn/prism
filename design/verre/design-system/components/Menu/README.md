# Menu

Menu contextuel et menu déroulant, en verre clair (`--dark` sur une photo ou dans la visionneuse).

- `.vr-menu__item` 36 px (48 px dans une `Sheet`), icône `muted`, raccourci à droite en `vr-kbd`.
- Sections : `.vr-menu__label` en capitales et `.vr-menu__sep`.
- Choix exclusif : `menuitemradio` + `aria-checked` et une coche `accent-text`.
- Action destructive en dernier, séparée, `.is-danger`.

Ouverture 150 ms (fondu + échelle 0,96 → 1). Sur mobile, un menu contextuel devient une `Sheet`. Correspondance shadcn/ui : `DropdownMenu` et `ContextMenu`.
