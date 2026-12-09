# Design — Liens directs vers les articles (fragments d'URL)

Date : 2026-12-07 · Statut : à valider · Taille : petit changement

## Intent

Pouvoir partager un lien vers un article précis, ou vers un endroit du fil, sans bouton de partage : l'URL de la barre d'adresse *est* le lien. Comportement strictement identique authentifié (Index `/`) et visiteur (PublicJourneyPage `/public-journey/:id`), mobile et desktop, hors partie admin.

## Approches

- **A (retenue)** : deux fragments. `#post=<uuid>` quand un article est ouvert (mis à jour à chaque navigation article→article) ; `#at=<uuid>` scroll-spy du fil. Arrivée : `#post=` ouvre l'article, `#at=` scrolle le fil jusqu'à la carte.
- B (rejetée) : un seul fragment, arrivée = scroll + ouverture auto — un lien de position dans le fil forcerait un article ouvert non demandé.
- Route serveur par article / slug court : rejetés — changement backend et migration pour un bénéfice cosmétique (UUID stable déjà exposé par l'API publique) ; le fragment n'est jamais envoyé au serveur, donc aucun impact passphrase.

## Design

### Écriture du hash

- **Ouverture d'article** : le fragment devient `#post=<uuid>`.
  - Desktop (dialog Radix, aucune manipulation d'historique existante) : `replaceState` à l'ouverture, `replaceState` à chaque changement d'article (chevrons, clavier ←/→), suppression du fragment à la fermeture.
  - Mobile : `MobileArticleView` pousse déjà UNE entrée `history.pushState({matkaArticleView:true}, "")` à l'ouverture et la consomme par `history.back()` (✕ ou retour Android). On **réutilise cette unique entrée** en lui passant l'URL `#post=<uuid>` au push, puis `replaceState` (jamais push) à chaque changement d'article — l'invariant « pas de nouvelle entrée par article » est respecté, aucun `popstate` parasite (le listener existant ferme la vue sur tout popstate). À la fermeture, le `history.back()` existant retombe sur l'URL pré-ouverture (sans `#post=`) : rien à nettoyer.
- **Scroll-spy du fil** : IntersectionObserver (root = viewport — les deux pages scrollent le window, aucun conteneur interne) sur les cartes du fil ; la carte courante = la PREMIÈRE carte en ordre d'affichage encore intersectante (choix d'implémentation v2.1.0 : les ratios IO gèlent entre franchissements de threshold — max-ratio sélectionnait une carte plus basse que la carte réellement lue ; un set de visibilité maintenu par entrées/sorties est toujours exact, et rootMargin compense le header sticky) fixe `#at=<uuid>` via `replaceState` (throttle léger). Actif en vues liste et grille, suspendu pendant qu'un article est ouvert (le fil est de toute façon figé par le scroll-lock), sans effet en vue carte. Suspendu aussi pendant un scroll programmatique d'arrivée.

### Lecture du hash (arrivée sur la page)

- Une fois les posts chargés — après les 3 sauts asynchrones d'Index (auth → journeys → posts) ou après le passage du gate passphrase public — on lit le fragment **une seule fois** :
  - `#post=<uuid>` : résolution par id dans la liste de la page, ouverture du dialog/vue article (force-open quelle que soit la vue/viewport, y compris le cas mobile+grille qui normalement ne dialogue pas — un lien partagé est une intention explicite), et positionnement du fil dessous sur la carte pour que la fermeture retombe au bon endroit.
  - `#at=<uuid>` : scroll du fil jusqu'à la carte (compensation du header sticky — mesuré dynamiquement, hauteurs différentes TopBar vs header public) + ring de surlignage (réutilise le pattern `highlightedPostId` d'Index, étendu à la page publique).
  - UUID inconnu/supprimé : fragment ignoré et nettoyé silencieusement.
- Résolution **toujours par UUID, jamais par index** : survit au `SortToggle` d'Index (asc/desc) et à la divergence d'ordre entre les deux pages (tri client vs ordre API).

### Uniformisation requise (faits de l'audit)

- Ancres DOM : `id={`post-${post.id}`}` aujourd'hui seulement sur les cartes liste d'Index → à passer aux cartes liste publique et aux deux grilles (`GridPostCard` n'a pas encore le prop `id`).
- Logique partagée dans un module/hook unique utilisé par les deux pages — comportement identique par construction, pas deux implémentations.

## Non-goals

- Aucun bouton de partage, aucun changement serveur, aucun slug/SEO, pas de scroll-restoration au-delà du fragment.
- Bug préexistant repéré par l'audit (non corrigé ici, à traiter à part) : sur la page publique, le clic sur un marqueur carte passe un index dans `postsWithCoordinates` alors que next/previous indexent `posts` — la chaîne suivant/précédent peut être fausse depuis la carte.

## Appels faits (non discutés, à vérifier en review)

- Arrivée `#post=` : le fil est aussi positionné sur la carte (post-close au bon endroit).
- Scroll-spy : throttle par rAF, hash inchangé si la carte courante (topmost en ordre d'affichage) ne change pas.
- Vue carte : pas de mise à jour du hash (pas de cartes).
