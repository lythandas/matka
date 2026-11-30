# Vue article mobile (visionneuse plein écran) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sur mobile, remplacer le dialog article par une visionneuse plein écran photo-first (photo ~62 % en contain, swipe horizontal = photo, vertical = article, plein écran photo par bouton CSS avec l'original seul).

**Architecture:** Nouveau composant `MobileArticleView` auquel `PostDetailDialog` délègue tout son rendu quand `useIsMobile()` (les parents Index/PublicJourneyPage ne changent pas — mêmes props). La logique de geste (axe dominant) est extraite en util pur testé par un check script, sur le modèle de `check:thumbs`.

**Tech Stack:** React 18 + TS + Tailwind + shadcn (repo existant), lucide-react, aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-11-30-mobile-article-view-design.md`

## Global Constraints

- Aucune nouvelle dépendance ; i18n : réutiliser les clés existantes (`postDetailDialog.*`), nouvelles clés fr/en/de/es seulement si un libellé manque.
- Gates : `npx tsc -p tsconfig.app.json --noEmit` propre, `npm run build` OK, eslint 0 erreur sur les fichiers touchés, tous les `npm run check:*` verts.
- Commits : Conventional Commits, second `-m` = `Ticket: perso/matka`. Branche `mobile-article-view` (depuis main).
- Jamais de `tofu plan/apply` (aucun impact infra ici) ; pas d'image dans une session agent (règle n°0).
- Seuil de swipe : 80 px (valeur du dialog actuel), axe dominant, pas de geste sous le seuil.

## Review Focus

- **Swipe diagonal** (dx≈dy) : règle déterministe — horizontal strictement supérieur en amplitude gagne, sinon vertical ; jamais de double déclenchement. → Task 1 (tests du tie et du presque-tie).
- **L'original ne doit pas se charger avant le plein écran** (économie du pipeline WebP) : le src original n'existe que dans la couche zoom. → Task 2 (code : swap conditionnel) + Task 4 (constat onglet réseau).
- **Post vidéo** : pas de bouton plein écran image (pas d'original à zoomer), vidéo lue avec ses contrôles dans la zone photo. → Task 2 + Task 4.
- **Post sans média ni localisation** : vue texte plein écran, pas de zone photo noire vide. → Task 2 + Task 4.
- **Desktop inchangé** : la délégation ne s'active que `isMobile` ; le dialog desktop ne bouge pas d'un pixel. → Task 3 + Task 4.

---

### Task 1: Util pur de résolution du geste + check script

**Files:**
- Create: `src/utils/articleGestures.ts`
- Create: `scripts/check-article-gestures.mjs`
- Modify: `package.json` (scripts, à côté de `check:thumbs`)

**Interfaces:**
- Produces: `export type ArticleSwipe = "photo-next" | "photo-previous" | "article-next" | "article-previous" | null;` et `export function resolveArticleSwipe(dx: number, dy: number, threshold?: number): ArticleSwipe` — dx/dy = position finale − initiale ; horizontal si `|dx| > |dy|` strict ; `null` sous le seuil. Consommé par Task 2.

- [ ] **Step 1: Écrire le check script en RED**

`scripts/check-article-gestures.mjs` sur le modèle de `scripts/check-thumb-urls.mjs` (import du module TS via le même mécanisme que `check:thumbs` — reproduire son prologue d'import textuel de `src/utils/mediaUrls.ts`, adapté à `articleGestures.ts`). Assertions :
`resolveArticleSwipe(100, 0)` → `"photo-next"` ; `(-100, 0)` → `"photo-previous"` ; `(0, 100)` → `"article-next"` (swipe vers le haut = suivant, comme le dialog : deltaY > seuil → onNext) ; `(0, -100)` → `"article-previous"` ; `(50, 30)` → `null` (sous le seuil) ; `(90, 95)` → `"article-previous"` (presque-tie, vertical domine) ; `(95, 90)` → `"photo-next"` ; `(95, 95)` → `"article-next"` (tie exact → vertical) ; `(120, 40)` → `"photo-next"` (horizontal domine net). Ajouter `"check:gestures": "node scripts/check-article-gestures.mjs"` dans `package.json`.

- [ ] **Step 2: Vérifier le RED**

Run: `npm run check:gestures`
Expected: FAIL — module `articleGestures` introuvable.

- [ ] **Step 3: Implémenter `articleGestures.ts`**

Signature ci-dessus, corps : sous le seuil sur les deux axes → `null` ; sinon axe dominant (`|dx| > |dy|` strictement → horizontal, sinon vertical) ; signe → direction. Default `threshold = 80`.

- [ ] **Step 4: Vérifier le GREEN**

Run: `npm run check:gestures`
Expected: PASS (toutes les assertions).

- [ ] **Step 5: Commit**

`git add src/utils/articleGestures.ts scripts/check-article-gestures.mjs package.json` puis `git commit -m "feat(mobile-view): swipe gesture resolver + check harness"` (+ `-m "Ticket: perso/matka"`).

### Task 2: Composant MobileArticleView

**Files:**
- Create: `src/components/MobileArticleView.tsx`

**Interfaces:**
- Consumes: `resolveArticleSwipe` (Task 1) ; `thumbnailUrl`, `fullSizeUrl`, `currentDialogThumbWidth` de `src/utils/mediaUrls.ts` ; `useTranslation`, `getDateFnsLocale`, `MapComponent`, `Avatar`/`getAvatarInitials`, `showError` (chaîne d'erreur de l'img : thumb → original → `/placeholder.svg`, copiée de `PostDetailDialog.tsx:184-197`, garde `getAttribute("src")`).
- Produces: `export interface MobileArticleViewProps { post: Post; isOpen: boolean; onClose: () => void; currentIndex: number; totalPosts: number; onNext: () => void; onPrevious: () => void; journey: Journey | null; }` (champs identiques à `PostDetailDialogProps`) et le composant par défaut `MobileArticleView: React.FC<MobileArticleViewProps>`. Consommé par Task 3.

- [ ] **Step 1: Implémenter le composant**

Structure de rendu (quand `isOpen`, sinon `null`) :
1. Racine `fixed inset-0 z-50 bg-background flex flex-col` (pas d'API fullscreen, pas d'entrée history — fermeture par bouton ✕).
2. Header : avatar + auteur, `format(created_at, 'PPP p')`, icône `MapPin` (h-4) si `post.coordinates` — sans libellé ; bouton ✕ → `onClose`.
3. Zone photo (~62 % : `flex-none` hauteur fixe en `vh`, fond noir, `object-contain`) si le post a des images **ou** une vidéo : image courante = `thumbnailUrl(fullSizeUrl(img), currentDialogThumbWidth()) ?? fullSizeUrl(img)` ; vidéo → `<video controls>` (et alors pas de bouton plein écran image). Chevrons gauche/droite + pastilles de comptage (styles du dialog). Bouton `Maximize` (coin haut droit de la zone) → `isPhotoZoom` true ; couche zoom `fixed inset-0 z-[60] bg-black` avec `src = fullSizeUrl(img)` **seulement dans cet état**, bouton `Minimize` pour sortir.
4. Post sans image mais avec `coordinates` : la `MapComponent` remplit la zone photo (`w-full h-full`).
5. Texte : titre + message scrollable (`flex-1 overflow-y-auto`), puis si `coordinates` **et** média : minimap `MapComponent` en bas après le texte (`h-48`) ; post texte seul sans coords : le texte occupe tout, pas de zone noire.
6. Gestes : `onTouchStart`/`onTouchEnd` sur la racine → `resolveArticleSwipe(dx, dy)` ; `article-next/previous` → `onNext/onPrevious` ; `photo-next/previous` → media index courant ±1 (modulo, garde du dialog). La couche zoom ne porte pas les gestes (pinch natif du navigateur sur l'img).
7. `currentIndex`/`totalPosts` : indicateur discret optionnel, même info que le dialog desktop.

- [ ] **Step 2: Gates statiques**

Run: `npx tsc -p tsconfig.app.json --noEmit && npx eslint src/components/MobileArticleView.tsx && npm run build`
Expected: tsc propre, eslint 0 erreur, build OK.

- [ ] **Step 3: Commit**

`git add src/components/MobileArticleView.tsx` puis `git commit -m "feat(mobile-view): fullscreen article viewer component"` (+ ticket).

### Task 3: Délégation depuis PostDetailDialog

**Files:**
- Modify: `src/components/PostDetailDialog.tsx` (après les hooks existants, ~ligne 85)

**Interfaces:**
- Consumes: `MobileArticleView` + `MobileArticleViewProps` (Task 2).
- Produces: rien de nouveau — comportement : rendu intégral délégué quand mobile.

- [ ] **Step 1: Déléguer**

Le composant a déjà `const isMobile = useIsMobile()` (ligne 42) et ses hooks d'état. Après le dernier hook (effet `fullscreenchange`, ~ligne 85), insérer : si `isMobile` → `return <MobileArticleView post={post} isOpen={isOpen} onClose={onClose} currentIndex={currentIndex} totalPosts={totalPosts} onNext={onNext} onPrevious={onPrevious} journey={journey} />;` — retour après tous les hooks, donc aucune hook conditionnel, règles de React respectées. Import en haut.

- [ ] **Step 2: Gates statiques**

Run: `npx tsc -p tsconfig.app.json --noEmit && npx eslint src/components/PostDetailDialog.tsx && npm run build && npm run check:thumbs && npm run check:gestures`
Expected: tout vert.

- [ ] **Step 3: Commit**

`git commit -m "feat(mobile-view): delegate mobile rendering to MobileArticleView"` (+ ticket).

### Task 4: Validation live + agents.md

**Files:**
- Modify: `agents.md` (section vue article mobile)

- [ ] **Step 1: Rebuild de la stack locale**

Run: `docker compose up -d --build app`
Expected: container Started.

- [ ] **Step 2: Protocole manuel (viewport mobile devtools sur http://localhost:8080, vues authentifiée + publique)**

Tap carte → vue plein écran (photo ~62 %, contain) ; chevrons + pastilles ; swipe horizontal = photo ; swipe vertical = article suivant/précédent ; bouton Maximize → plein écran noir et **l'original n'apparaît dans l'onglet réseau qu'à ce moment** ; Minimize → retour ; ✕ → fermeture ; post avec localisation + photos → minimap en bas après le texte, MapPin sans libellé ; post sans image + localisation → carte dans la zone photo ; post texte seul → texte plein écran ; post vidéo → contrôles, pas de bouton zoom ; post 5 photos local (54b5e002) et 2 photos + coords (94523e93) pour les scénarios.

- [ ] **Step 3: Desktop non régressé**

Fenêtre ≥ lg : dialog deux colonnes inchangé, bouton fullscreen API toujours là, swipe mobile inactif.

- [ ] **Step 4: agents.md + commit**

Documenter la vue (composant, délégation, gestes, invariant original-uniquement-au-zoom) et les points en suspens (seuils à régler sur téléphone réel, animation différée sur `cosmetic-changes`). Commit `docs(agents): mobile article view`.

- [ ] **Step 5: Bilan à l'utilisateur**

Gates + constats live + commit list ; merge/push/tag à la validation (v1.6.0 si les cosmétiques partent ensemble, sinon v1.5.1).
