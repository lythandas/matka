# Article Deep Links (fragments d'URL) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Partage d'un lien vers un article (`#post=<uuid>`, mis à jour pendant la navigation article) ou vers une position du fil (`#at=<uuid>`, scroll-spy), comportement identique authentifié/public et mobile/desktop.

**Architecture:** Logique pure dans `src/utils/postHash.ts` (validée par un check script node, convention check:*) ; un hook unique `src/hooks/usePostHashLinks.ts` consommé par Index et PublicJourneyPage (scroll-spy + arrivée + scroll/ring) ; écriture du `#post=` dans PostDetailDialog lui-même (composant partagé des deux pages et des deux viewports), par `replaceState` uniquement — l'entrée `pushState` existante de MobileArticleView n'est jamais dupliquée ni contournée.

**Tech Stack:** React 18 + react-router (BrowserRouter), TypeScript, esbuild + node:assert pour les checks (pas de framework de tests dans ce repo — les vérifications React passent par le typecheck + la stack docker locale).

**Spec:** `docs/superpowers/specs/2026-12-07-article-deep-links-design.md`

## Global Constraints

- Résolution **toujours par UUID, jamais par index** (survit au SortToggle d'Index et à la divergence d'ordre public/auth).
- **Aucun `pushState` nouveau** hors celui, unique, déjà fait par MobileArticleView à l'ouverture ; tout le reste est `replaceState`.
- Le listener popstate de MobileArticleView ferme la vue sur TOUT popstate — notre code ne doit jamais en déclencher pendant que la vue est ouverte.
- Aucun changement serveur, aucun bouton de partage.
- Gate typecheck : `npx tsc -p tsconfig.app.json --noEmit` doit rester propre.
- Version : bump minor (v2.1.0) au commit final, pas de breaking change.
- Interdiction totale d'images dans toute session/subagent (règle globale n°0).

## Review Focus

- **Fermeture mobile par retour/✕** : le cleanup de PostDetailDialog ne doit PAS stripper un `#at=` pré-existant — garder le hash courant seulement s'il vaut encore notre `#post=` (test live : scroller (`#at=`), ouvrir un article, fermer par ✕ → l'URL retombe sur `#at=` d'avant l'ouverture).
- **Course arrivée vs spy** : le scroll-spy ne doit pas écraser un `#post=` d'arrivée pas encore consommé — le spy ne s'active qu'après résolution de l'arrivée (test live : recharger avec `#post=`, l'article s'ouvre, l'URL reste `#post=`).
- **UUID inconnu/shape invalide** : `#post=` vide, `#Post=`, fragment étranger, post supprimé ou d'un autre voyage → page normale, hash nettoyé, aucun crash (couvert par le check script pour le parse, test live pour l'UUID inconnu).
- **Onglet drafts / vue carte** : spy silencieux (ancres absentes — Tabs Radix démonte l'onglet inactif, vue map sans cartes), hash inchangé, pas d'erreur sur éléments manquants.
- **#post= sur Index mobile+grille** : force-ouverture du dialog (contourne volontairement la branche « saut vers liste » de handlePostClick) — intention explicite du lien partagé.
- **Limite connue (design)** : sur Index, un `#post=` dont le post n'est pas dans le voyage sélectionné est ignoré silencieusement (pas d'auto-switch de voyage — enhancement future).

---

### Task 1: Util pur `postHash.ts` + check script

**Files:**
- Create: `src/utils/postHash.ts`
- Create: `scripts/check-post-hash.mjs`
- Modify: `package.json` (scripts)

**Interfaces:**
- Produces:
  - `postAnchorId(postId: string): string` — retourne `post-${postId}`.
  - `parsePostHash(hash: string): { kind: "post" | "at"; postId: string } | null` — accepte `#post=<id>` et `#at=<id>` (préfixe et kind en minuscules exactement, id non vide) ; tout le reste → `null`.
  - `buildPostHash(kind: "post" | "at", postId: string): string` — retourne `#post=<id>` / `#at=<id>`.
  - `pickTopVisibleCard(ratios: ReadonlyMap<string, number>): string | null` — id de la carte au ratio maximal ; `null` si map vide ou tous les ratios à 0. **[Divergence résolue en Task 7 :]** le live check a montré que les ratios gèlent entre franchissements de threshold (`threshold: 0` ne re-notifie que les entrées/sorties) — le contrat final (commit febf5b7, le check script fait autorité) est « première carte en ordre d'affichage encore intersectante », via un set de visibilité maintenu exact par les callbacks, avec rootMargin compensant le header sticky.
- Les tasks 3–6 consomment ces quatre fonctions via `import { … } from "@/utils/postHash"` (check script via `../node_modules/.cache/post-hash.mjs`).

- [ ] **Step 1: Écrire le check script en échec**

`scripts/check-post-hash.mjs`, même structure que `scripts/check-post-dates.mjs` (en-tête commenté, `node:assert` uniquement, import dynamique de `../node_modules/.cache/post-hash.mjs`). Assertions minimales :

```js
assert.equal(parsePostHash("#post=abc-123"), { kind: "post", postId: "abc-123" });
assert.equal(parsePostHash("#at=xyz"), { kind: "at", postId: "xyz" });
assert.equal(parsePostHash("#post="), null);          // id vide
assert.equal(parsePostHash("#Post=abc"), null);       // case
assert.equal(parsePostHash("#comment"), null);        // fragment étranger
assert.equal(parsePostHash(""), null);
assert.equal(parsePostHash("post=abc"), null);        // sans #
assert.equal(buildPostHash("post", "abc"), "#post=abc");
assert.equal(buildPostHash("at", "abc"), "#at=abc");
assert.equal(postAnchorId("abc"), "post-abc");
assert.equal(pickTopVisibleCard(new Map([["a", 0.9], ["b", 0.4]])), "a");
assert.equal(pickTopVisibleCard(new Map([["a", 0], ["b", 0]])), null);
assert.equal(pickTopVisibleCard(new Map()), null);
console.log("postHash: ok");
```

- [ ] **Step 2: Ajouter le script npm et vérifier l'échec**

Dans `package.json` (à côté de `check:gestures`) :
`"check:deeplinks": "esbuild src/utils/postHash.ts --format=esm --outfile=node_modules/.cache/post-hash.mjs --log-level=error && node scripts/check-post-hash.mjs"`

Run: `npm run check:deeplinks`
Expected: FAIL (module `postHash.ts` inexistant → esbuild error)

- [ ] **Step 3: Implémenter `src/utils/postHash.ts`**

Quatre fonctions pures exportées, signatures ci-dessus, aucun import. `parsePostHash` : regex `^#(post|at)=(.+)$` sur le hash brut (le `window.location.hash` inclut le `#`).

- [ ] **Step 4: Vérifier le passage**

Run: `npm run check:deeplinks`
Expected: PASS, sortie `postHash: ok`

- [ ] **Step 5: Commit**

```bash
git add src/utils/postHash.ts scripts/check-post-hash.mjs package.json
git commit -m "feat(deeplinks): postHash util (parse/build/pickTopVisible) + check:deeplinks"
```

---

### Task 2: Ancres `post-<id>` uniformes sur les cartes

**Files:**
- Modify: `src/components/GridPostCard.tsx` (props, ~l.20-38)
- Modify: `src/pages/Index.tsx` (grille ~l.517, liste ~l.489)
- Modify: `src/pages/PublicJourneyPage.tsx` (liste ~l.308, grille ~l.324)

**Interfaces:**
- Consumes: `postAnchorId` de `src/utils/postHash.ts`.
- Produces: tout post publié rendu en vue liste OU grille, sur les deux pages, porte `id={postAnchorId(post.id)}` sur son élément racine `<Card>`. Le hook du Task 3 s'appuie sur ces ancres.

- [ ] **Step 1: Ajouter `id?: string` à GridPostCard**

Comme ListPostCard l'a déjà (props l.21, appliqué l.55) : prop optionnelle, appliquée sur le `<Card>` racine.

- [ ] **Step 2: Passer l'ancre aux 4 endroits**

Index liste (remplacer le littéral `` `post-${post.id}` `` par `postAnchorId(post.id)`), Index grille, Public liste, Public grille : `id={postAnchorId(post.id)}` + import du helper dans les deux pages.

- [ ] **Step 3: Vérifier**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: propre. (Vérification visuelle des ancres au Task 7 en live.)

- [ ] **Step 4: Commit**

```bash
git add src/components/GridPostCard.tsx src/pages/Index.tsx src/pages/PublicJourneyPage.tsx
git commit -m "feat(deeplinks): uniform post-<id> anchors on list and grid cards, both pages"
```

---

### Task 3: Hook `usePostHashLinks` (spy + arrivée + scroll/ring)

**Files:**
- Create: `src/hooks/usePostHashLinks.ts`

**Interfaces:**
- Consumes: `parsePostHash`, `buildPostHash`, `postAnchorId`, `pickTopVisibleCard` (Task 1).
- Produces:
  ```ts
  interface UsePostHashLinksOptions {
    posts: Post[];        // liste ordonnée affichée (displayedPosts côté Index, posts côté Public)
    ready: boolean;       // posts chargés ET gate d'accès passé (auth/passphrase)
    spyActive: boolean;   // vue avec cartes (list|grid) ET aucun article ouvert
    onOpenPost: (post: Post, index: number) => void; // force-ouverture, toute vue/viewport
  }
  function usePostHashLinks(opts: UsePostHashLinksOptions): {
    highlightedPostId: string | null;  // ring de surlignage, auto-clear 1600 ms
    highlightPost: (postId: string) => void;
  };
  ```
- Les tasks 4–6 consomment ce hook. Le ring s'applique par les pages via `className` conditionnelle sur les cartes (pattern existant Index l.496-499).

- [ ] **Step 1: Implémenter le hook — arrivée**

Refs internes : `arrivalHandledRef` (une seule consommation par chargement de page). Effect `[ready, posts]` : si `!ready || arrivalHandledRef.current` → return. Marquer handled. `parsePostHash(window.location.hash)` :
- `{ kind: "post", postId }` : chercher l'index par id dans `posts` ; trouvé → `onOpenPost(post, index)` puis `scrollToCard(postId)` (positionner le fil dessous, SANS ring) ; absent → `replaceState` strip.
- `{ kind: "at", postId }` : id présent dans `posts` → `scrollToCard(postId)` + `highlightPost(postId)` ; absent → strip.
- `null` : rien (fragment étranger ou pas de hash).

`scrollToCard(postId)` (privé) : `document.getElementById(postAnchorId(postId))`, sinon return ; hauteur du header sticky mesurée dynamiquement (`document.querySelector('header')?.getBoundingClientRect().height`, fallback 64 — les deux layouts rendent `<header … sticky top-0 z-30>` : TopBar.tsx l.54, PublicPageLayout.tsx l.54) ; `window.scrollTo({ top: Math.max(0, elTop + scrollY - headerH - 16), behavior: "smooth" })`.

`highlightPost` / `highlightedPostId` : state + timer 1600 ms auto-clear, exactement le pattern existant d'Index (l.392-405), exposé pour que le flow calendrier d'Index le réutilise.

- [ ] **Step 2: Implémenter le hook — scroll-spy**

Effect `[spyActive, postsIdsKey]` (postsIdsKey = `posts.map(p => p.id).join(",")`), avec condition interne `if (!spyActive || !arrivalHandledRef.current) return` — le spy ne s'active qu'après la consommation du hash d'arrivée (Review Focus n°2 ; une ref ne va pas dans le tableau de dépendances, elle se lit dans le corps). IntersectionObserver root par défaut (les deux pages scrollent le window — audit §5) ; observer `getElementById(postAnchorId(p.id))` pour chaque post (élément absent → ignorer : onglet drafts démonté, vue map). Set interne des cartes intersectantes (maintenu exact par entrées/sorties — voir divergence Task 1) ; à chaque callback : `pickTopVisibleCard` (topmost en ordre d'affichage) → si l'id a changé, `history.replaceState(null, "", buildPostHash("at", id))`. Cleanup : disconnect. Le hash ne change pas si la carte la plus visible ne change pas.

- [ ] **Step 3: Vérifier**

Run: `npx tsc -p tsconfig.app.json --noEmit && npm run check:deeplinks`
Expected: propre + PASS. (Le hook n'a pas de test automatisable sans framework — comportement vérifié en live au Task 7.)

- [ ] **Step 4: Commit**

```bash
git add src/hooks/usePostHashLinks.ts
git commit -m "feat(deeplinks): usePostHashLinks hook (arrival, scroll-spy, highlight ring)"
```

---

### Task 4: Écriture du `#post=` dans PostDetailDialog

**Files:**
- Modify: `src/components/PostDetailDialog.tsx` (nouvel effect dans le corps du composant, avant l'early return mobile ~l.313)

**Interfaces:**
- Consumes: `buildPostHash` (Task 1).
- Produces: pendant qu'un article est ouvert, `window.location.hash` vaut `#post=<post.id courant>`, mis à jour à chaque changement d'article, quel que soit le viewport ou la page hôte. Aucune nouvelle entrée d'historique.

- [ ] **Step 1: Ajouter l'effect `[isOpen, post.id]`**

Ouvert : `history.replaceState(null, "", buildPostHash("post", post.id))`.
Cleanup (fermeture ou changement d'article) : **uniquement si** `window.location.hash === buildPostHash("post", postIdDuRenduEnCours)` → `history.replaceState(null, "", window.location.pathname + window.location.search)`. Le garde est ce qui protège le cas mobile : le ✕/retour Android passent par `history.back()` AVANT le démontage, l'URL est déjà retombée sur le hash pré-ouverture (`#at=` ou rien) → pas de strip (Review Focus n°1).
Enchaînement article→article : cleanup strip (`#post=old` est bien le hash courant) puis setup réécrit `#post=new` — deux replaceState consécutifs, aucun push.
Aucune modification de MobileArticleView : ses effects enfants s'exécutent AVANT ceux du parent (React), donc son `pushState` à l'entrée nue précède notre rewrite — l'entrée unique existante porte le fragment, et son `history.back()` de fermeture retombe sur l'URL pré-ouverture.

- [ ] **Step 2: Vérifier**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: propre.

- [ ] **Step 3: Commit**

```bash
git add src/components/PostDetailDialog.tsx
git commit -m "feat(deeplinks): dialog sets #post=<uuid> while an article is open (replaceState only)"
```

---

### Task 5: Câblage Index (authentifié)

**Files:**
- Modify: `src/pages/Index.tsx`

**Interfaces:**
- Consumes: `usePostHashLinks` (Task 3), ancres du Task 2, ring existant.
- Produces: comportement deeplink complet côté authentifié.

- [ ] **Step 1: Instancier le hook**

```ts
const { highlightedPostId, highlightPost } = usePostHashLinks({
  posts: displayedPosts,
  ready: !!selectedJourney && posts.length > 0,
  spyActive: viewMode !== 'map' && !isDetailDialogOpen,
  onOpenPost: (post, index) => {
    setSelectedPostForDetail(post);   // force-ouverture : NE PAS passer par
    setSelectedPostIndex(index);       // handlePostClick (branche mobile+grille
    setIsDetailDialogOpen(true);       // = saut vers liste, contournée par design)
  },
});
```
Supprimer l'état local `highlightedPostId` + son effect timer (l.392-405) — remplacés par le hook ; `handleCalendarDateSelect` appelle `highlightPost(postId)` au lieu de `setHighlightedPostId`. `postIdToScrollTo` et son effect restent intacts (flow calendrier/saut mobile-grille).

- [ ] **Step 2: Étendre le ring à la grille**

Le className conditionnel `ring-2 ring-primary ring-offset-2 ring-offset-background` (l.496-499, liste) est ajouté aux `GridPostCard` de la grille (l.517+) sur le même test `post.id === highlightedPostId`.

- [ ] **Step 3: Vérifier**

Run: `npx tsc -p tsconfig.app.json --noEmit`
Expected: propre.

- [ ] **Step 4: Commit**

```bash
git add src/pages/Index.tsx
git commit -m "feat(deeplinks): wire usePostHashLinks into Index (arrival, spy, shared highlight ring)"
```

---

### Task 6: Câblage PublicJourneyPage (visiteur)

**Files:**
- Modify: `src/pages/PublicJourneyPage.tsx`

**Interfaces:**
- Consumes: `usePostHashLinks` (Task 3), ancres du Task 2.
- Produces: comportement deeplink complet côté visiteur — identique au Task 5 par construction (même hook).

- [ ] **Step 1: Instancier le hook**

```ts
const { highlightedPostId } = usePostHashLinks({
  posts,
  ready: !loading && !error && !showPassphraseForm, // le hash survit au gate passphrase (fragment client-side)
  spyActive: viewMode !== 'map' && !isDetailDialogOpen,
  onOpenPost: (post, index) => {
    setSelectedPostForDetail(post);
    setSelectedPostIndex(index);
    setIsDetailDialogOpen(true);
  },
});
```
`onOpenPost` duplique les trois setters (pas de factorisation : handlePostClick public n'a pas de branche viewport, l'extraire pour trois lignes n'apporte rien).

- [ ] **Step 2: Ring sur les cartes publiques**

className conditionnel `post.id === highlightedPostId && 'ring-2 ring-primary ring-offset-2 ring-offset-background'` sur ListPostCard ET GridPostCard publics (même classes qu'Index).

- [ ] **Step 3: Vérifier**

Run: `npx tsc -p tsconfig.app.json --noEmit && npm run check:deeplinks && npm run check:thumbs && npm run check:layout && npm run check:dates && npm run check:gestures`
Expected: tout propre/PASS.

- [ ] **Step 4: Commit**

```bash
git add src/pages/PublicJourneyPage.tsx
git commit -m "feat(deeplinks): wire usePostHashLinks into PublicJourneyPage (identical to Index)"
```

---

### Task 7: Vérification live + finalisation

**Files:**
- Modify: `agents.md` (racine du repo)

**Interfaces:**
- Consumes: tout ce qui précède, via la stack docker locale (http://localhost:8080 — règle projet : tester en live avant de merger).

- [ ] **Step 1: Vérification live desktop**

Stack locale lancée, tester sur `/` (auth) et `/public-journey/<id>` (copier un publicLinkId réel) :
1. Ouvrir un article → URL `#post=<uuid>` ; chevrons/clavier ←/→ → le hash suit chaque article ; fermer → hash retiré.
2. Recoller l'URL copiée dans un onglet neuf → l'article s'ouvre directement + le fil est positionné sur la carte.
3. `#at=<uuid>` dans un onglet neuf → scroll jusqu'à la carte + ring 1,6 s.
4. Scroller le fil (vues liste ET grille) → `#at=` suit la carte la plus visible, sans entrée d'historique (back ne rejoue pas les scrolls).
5. UUID bidon (`#post=deadbeef`) → page normale, hash nettoyé.
6. Vue map → aucun changement de hash.

- [ ] **Step 2: Vérification live mobile (viewport < 768, mode device toolbar)**

7. Ouvrir un article → `#post=` ; swipe article→article → le hash suit ; ✕ et back navigateur ferment la vue ; l'URL retombe sur le hash pré-ouverture.
8. Ouvrir depuis `#at=<uuid>` pré-ouverture (scroller, ouvrir, fermer) — Review Focus n°1.
9. `#post=` sur Index en vue grille mobile → l'article s'ouvre directement (pas de saut vers liste).
10. Voyage public protégé par passphrase : arriver avec `#post=` → formulaire passphrase d'abord, article ouvert après déblocage.

- [ ] **Step 3: Vérifier les gates**

Run: `npx tsc -p tsconfig.app.json --noEmit && npm run check:deeplinks && npm run lint`
Expected: propre.

- [ ] **Step 4: Finaliser**

Mettre à jour `agents.md` (feature, version, tickets/points en suspens). Puis commit final de version (convention du repo — version dans le message comme les v2.0.x précédents) :

```bash
git add agents.md
git commit -m "feat(deeplinks): shareable #post/#at article links, auth+public, mobile+desktop (v2.1.0)"
```

- [ ] **Step 5: Diff final à l'utilisateur avant push**

Montrer le diff complet et la matrice de tests exécutée, demander la validation avant commit/push (règle projet n°10).
