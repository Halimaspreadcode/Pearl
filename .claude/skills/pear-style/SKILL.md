---
name: pear-style
description: Style visuel « Pear » (éditorial, papier chaud, police Quicksand, couleurs poire, mouvements doux, inspiré de Dia). À utiliser dès qu'on crée ou retouche une interface, une landing, un écran de connexion, une console, un tableau de bord ou un favicon et que l'utilisateur demande « le style Pear », « comme Pear », « comme Dia », ou un design premium/épuré.
---

# Style Pear

Un langage visuel éditorial, calme et premium, proche du navigateur Dia
(diabrowser.com). Tout doit sembler imprimé sur du papier chaud : peu de
couleur, beaucoup d'air, des filets fins, une typographie qui porte le design.

## Ce que l'utilisateur aime / n'aime pas (retours réels)

Aime : épuré, premium, fluide, animations très douces, halos légers, papier
chaud, la police Quicksand partout, un mot clé des titres en plus clair, couleurs de la poire,
interfaces « co-construites » (l'utilisateur compose ce qu'il voit).

N'aime pas :
- les points/puces décoratifs dans les bandeaux défilants ;
- les sites affichés en simples points de couleur : écrire leur code ou leur nom ;
- les écrans de connexion en fenêtre par-dessus l'app : une vraie page (/login) ;
- les champs encadrés de noir franc ;
- les animations qui rebondissent ou « en font trop » ;
- les gros blocs CTA chargés sous le héros ;
- les icônes de marque partout (le mot-symbole texte suffit) ;
- le jargon métier imposé (ex. tickets P1/P2) dans un produit générique ;
- les squelettes de chargement qui montrent des données d'un autre métier.

## Jetons

```css
:root {
  /* Papier & encre */
  --paper: #FBFAF6;  --paper-2: #F4F2EC;  --card: #FFFFFF;  --hover: #F7F5EF;
  --ink: rgba(0,0,0,.86); --ink-2: rgba(0,0,0,.62); --ink-3: rgba(0,0,0,.42);
  --rule: rgba(0,0,0,.08); --rule-2: rgba(0,0,0,.14);
  /* Poire */
  --pear-green: #7E9A35; --pear-green-d: #5E7A22; --pear-green-l: rgba(126,154,53,.14);
  --pear-yellow: #E3BD3A; --pear-orange: #E0843A;
  /* Typo : Quicksand partout (choix de l'utilisatrice, déc. 2026).
     Les anciens noms (Instrument Serif, Geist, Geist Mono…) désignent
     Quicksand dans css/fonts.css. */
  --serif: 'Quicksand', 'Helvetica Neue', Arial, sans-serif; /* titres, grands chiffres */
  --sans: 'Quicksand', 'Helvetica Neue', Arial, sans-serif;  /* texte, 400–500 */
  --mono: 'Quicksand', 'Helvetica Neue', Arial, sans-serif;  /* étiquettes */
}
:root[data-theme="dark"] {                 /* nuit chaude, jamais noir pur */
  --paper: #121210; --paper-2: #171715; --card: #1B1B18; --hover: #22221E;
  --ink: rgba(255,255,255,.9); --ink-2: rgba(255,255,255,.64); --ink-3: rgba(255,255,255,.44);
  --rule: rgba(255,255,255,.08); --rule-2: rgba(255,255,255,.14);
  --pear-green: #9DB84E;
}
```

Palette des graphiques (validée daltonisme) :
clair `#6F8A2A · #D9A520 · #B9472A`, sombre `#4C8433 · #C2941D · #D9483A`.
Le jaune est toujours accompagné d'une étiquette ou d'un tableau.

## Règles de composition

- **Titres** : Quicksand 400, 40–56 px, interlignage ~1.02, un mot
  plus clair, droit (Quicksand n'a pas d'italique) (`Bonjour, <em>Awa</em>.`, `Ce que Pear <em>encaisse</em>.`).
- **Sur-titres / étiquettes** : Quicksand 500, 10.5–12 px, MAJUSCULES, `letter-spacing: .1em`, `--ink-3`.
- **Texte** : Quicksand 14.5–16 px, poids 400 ; 500–600 pour l'emphase. Pas de gras 700.
- **Grands chiffres** (KPI) : Quicksand 400, 34–46 px, `tabular-nums`.
- **Cartes** : fond `--card`, filet 1px `--rule`, rayon 14 px, padding 20–22 px,
  pas d'ombre (ou ombre très diffuse pour les panneaux flottants).
- **Bandes de KPI** : une seule carte découpée par des filets verticaux.
- **Boutons** : pilule (`border-radius: 999px`), 36 px ; principal = noir
  (`#111`, texte papier) ; secondaire = blanc + filet. Pressé : `scale(.98)`.
- **Champs** : fond blanc, filet `rgba(0,0,0,.08)`, rayon 14 px ; focus = filet
  vert `rgba(126,154,53,.32)` + halo `0 0 0 5px rgba(126,154,53,.07)`. Jamais de bordure noire.
- **Statuts** : petit point coloré + libellé (jamais la couleur seule).
- **Tags** : pilule à filet, texte mono 10.5 px.
- **Tableaux** : en-têtes mono majuscules, filets fins, survol `--hover`.
- **Navigation** : barre latérale `--paper-2`, élément actif = carte blanche +
  trait vert de 2 px à gauche ; groupes en mono.
- **Panneaux latéraux** : flottants (marges 10 px, rayon 18 px), glissent de la
  droite en `.45s cubic-bezier(.2,.8,.2,1)`, fond voilé très léger sans flou fort.
- **Palette de commandes** ⌘K / `/` : groupes en mono, clavier ↑ ↓ ↵ Échap.
- **Notifications** : pilule noire en bas au centre, pas d'`alert()`.
- **Écrans de connexion** : écran partagé, à gauche une vitrine de cartes-images
  flottantes (parallaxe douce), à droite le formulaire sobre.
- **Marque** : mot-symbole texte « Pear » ; pas de logo-icône dans l'UI.
- **Favicon** : carré arrondi en dégradé jaune → vert → orange (reflet blanc
  en haut à gauche), avec seulement le haut d'une poire blanche qui sort du bas
  en arc, tige et feuille.

## Mouvement

- Apparition des blocs : `opacity 0→1` + `translateY(6px)→0`, .5 s,
  `cubic-bezier(.2,.8,.2,1)`, décalage 40 ms entre blocs.
- Transitions d'état : .2–.45 s, jamais de rebond ni de ressort exagéré.
- Toujours respecter `prefers-reduced-motion`.

## Contenu

- Bilingue FR/EN cohérent, bascule visible.
- Produit générique : pas de vocabulaire d'un seul métier dans les écrans
  communs ; le client compose son tableau de bord (widgets glisser-déposer).
- Montants dans la devise du pays de l'utilisateur.

## Références dans ce dépôt

`public/platform/site.css` (site), `public/css/pear-theme.css` (application),
`public/css/fields.css` (champs), `public/platform/console.css` (console),
`public/css/showcase.css` (vitrine des écrans de connexion),
`public/img/pear-icon.svg` (favicon).
