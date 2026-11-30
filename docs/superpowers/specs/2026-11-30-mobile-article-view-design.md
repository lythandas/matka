# Vue article mobile (option A — visionneuse plein écran) — design

Validé en brainstorming le 2026-11-30, mockup `docs/mockups/mobile-article-view.html`
(données réelles de la stack locale). L'utilisateur a choisi l'option A et confirmé le
swipe vertical article suivant/précédent.

## Intent et pourquoi

Sur mobile, un article ne permet pas de voir les photos en grand : la colonne média du
dialog est plafonnée (~55 % de l'écran, `min-h-[50vh]` dans un dialog 90vh) et le seul
agrandissement repose sur `requestFullscreen()` sur un `div`, que Safari iOS ne supporte
pas (vidéo seulement). Objectif : une vue article mobile « photo d'abord », du niveau
d'Immich/Google Photos, qui reste économe en données (priorité mobile explicite).

## Goals

- Photo grande (~62 % de l'écran, `object-contain`, jamais rognée) dans un écran plein.
- Navigation photo **horizontale** (swipe + chevrons + pastilles de comptage — les mêmes
  que le dialog desktop), navigation article **verticale** (swipe up = suivant, down =
  précédent — geste actuel conservé).
- Plein écran photo par le **bouton fullscreen (icône Maximize, coin haut droit) comme
  en desktop** → plein écran 100 % **CSS** (`fixed inset-0`, aucune API fullscreen)
  avec l'original + pinch natif du navigateur ; retour par le même bouton (Minimize).
- Vignette seulement (w800/w1600 via `dialogThumbWidth`) tant qu'on ne tape pas ;
  l'original ne se charge qu'à l'ouverture du zoom — cohérent avec le pipeline WebP.
- Texte de l'article scrollable sous la photo ; date/auteur conservés ; localisation
  indiquée par l'icône MapPin seule (pas de libellé).
- **Carte (minimap)** : en bas, après le texte, pour privilégier le texte — sauf post
  sans image, où la carte prend la place de la zone photo.

## Non-goals

- Desktop inchangé (dialog deux colonnes actuel, son bouton fullscreen API peut rester).
- Pas d'implémentation custom du pinch-zoom (le navigateur sait le faire sur l'img).
- Pas de changement au fil/grille ni au pipeline vignettes (seul le consommateur change).
- Vidéo : lue dans la même zone photo (comportement identique au dialog), zoom non
  applicable.

## Approaches

- **A — visionneuse plein écran (choisie)** : écran dédié photo-first, gestes
  orthogonalisés (horizontal photo, vertical article), zoom CSS. Le plus proche de
  l'usage attendu (« voir les photos en gros »), zéro full-res tant qu'on ne demande
  pas, fonctionne iOS. Coût : un composant/état de plus, gestion du retour.
- **B — sheet extensible vaul (snap points)** : moins de rupture, mais le « grand »
  n'arrive qu'après un drag et la photo de niveau 1 reste moyenne. Écartée.
- **C — correctif minimal** (CSS fullscreen dans le dialog actuel) : répare le zoom,
  pas la vue (texte toujours coincé). Écartée.

## Le comment (décidé)

- Nouveau composant `src/components/MobileArticleView.tsx`, rendu par **délégation depuis
  `PostDetailDialog`** quand `useIsMobile()` (retour anticipé après les hooks du dialog) —
  les parents Index + PublicJourneyPage ne changent pas, l'interface de props est
  identique. Le dialog reste la voie desktop. Le maximum de logique (état média courant, handlers
  swipe vertical, préchargement, fallback vignette→original→placeholder) est repris du
  dialog, pas réécrit : extraire en hooks partagés si ça tient en propre, sinon
  dupliquer le mince reste.
- Plein écran photo : état local `isPhotoZoom`, rendu `fixed inset-0 z-50 bg-black`,
  `src` = original **seulement dans cet état** (swap comme `isFullScreen` du dialog,
  retombe à la sortie).
- Gestes : détection d'axe dominante au touchend (seuil ~80 px, déjà en place pour le
  vertical) ; horizontal → photo suivante/précédente ; vertical → article suivant /
  précédent ; zoom photo via le bouton fullscreen (pas de tap sur l'image). En zoom :
  bouton Minimize → retour article (le pinch natif pan/zoom l'img).
- Post sans image : la carte prend la zone photo ; post texte seul sans localisation :
  la vue devient l'article plein écran (texte), pas de zone photo vide.
- Variante servie : `dialogThumbWidth` (invariant : le préchargement idle précharge
  exactement ce que la vue affichera). Le seuil DPR3 (note #7) se règle séparément.
- Fermeture : bouton ✕. Le swipe vertical reste réservé à la navigation article.
- i18n : clés existantes réutilisées (`postDetailDialog.*`) ; nouvelles clés
  uniquement si un libellé manque (fr/en/de/es).

## Resté au builder

- Seuils exacts des gestes (tap vs swipe, axe dominant) à régler sur téléphone réel.
- Entrée historique ou non (bouton retour Android / geste iOS ferme-t-il la vue) —
  décision à prendre à l'implémentation, défaut : pas d'entrée history (fermeture ✕).
- Animation de transition (fade/slide) — cosmétique, branch `cosmetic-changes` ensuite.

## Validation

Stack locale http://localhost:8080 en viewport mobile (devtools) puis sur téléphone
réel via l'IP LAN ; `npx tsc -p tsconfig.app.json --noEmit` propre ; `npm run build` ;
`check:thumbs`/`check:layout`/`check:dates` verts ; vérifier sur le fil : tap carte →
vue article, swipe photo/article, tap photo → original au zoom seulement (onglet
réseau), ✕, vue publique + authentifiée, post vidéo, post texte seul (pas de zone
photo), retour desktop inchangé.
