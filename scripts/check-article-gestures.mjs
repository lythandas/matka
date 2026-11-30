// Check harness for src/utils/articleGestures.ts — dependency-free, node:assert only.
// Run via `npm run check:gestures`, which first transpiles the TS util with
// esbuild into node_modules/.cache/article-gestures.mjs (imported below).
import assert from "node:assert";
import * as mod from "../node_modules/.cache/article-gestures.mjs";

const { resolveArticleSwipe, SWIPE_THRESHOLD } = mod;

// --- Exported surface ------------------------------------------------------
assert.equal(typeof resolveArticleSwipe, "function", "resolveArticleSwipe exporté");
assert.equal(SWIPE_THRESHOLD, 80, "seuil par défaut = 80");

// --- Axe horizontal : photos (dx dominant, |dx| > |dy| strict) ---------------
assert.equal(resolveArticleSwipe(100, 0), "photo-next", "dx +100 → photo suivante");
assert.equal(resolveArticleSwipe(-100, 0), "photo-previous", "dx -100 → photo précédente");
assert.equal(resolveArticleSwipe(120, 40), "photo-next", "horizontal domine net → photo-next");

// --- Axe vertical : articles (dy > 0 → suivant, comme le dialog) -------------
assert.equal(resolveArticleSwipe(0, 100), "article-next", "dy +100 → article suivant");
assert.equal(resolveArticleSwipe(0, -100), "article-previous", "dy -100 → article précédent");

// --- Seuil par défaut (80) : sous le seuil sur les deux axes → null ----------
assert.equal(resolveArticleSwipe(50, 30), null, "50,30 sous le seuil → null");

// --- Ties et quasi-ties : vertical gagne quand |dx| ne dépasse pas |dy| ------
// Deltas = start − end (convention dialog) : dy > 0 = doigt vers le haut.
assert.equal(resolveArticleSwipe(90, 95), "article-next", "presque-tie, vertical domine, dy > 0 → suivant");
assert.equal(resolveArticleSwipe(90, -95), "article-previous", "presque-tie, vertical domine, dy < 0 → précédent");
assert.equal(resolveArticleSwipe(95, 90), "photo-next", "horizontal dépasse strictement");
assert.equal(resolveArticleSwipe(95, 95), "article-next", "tie exact → vertical");

// --- Seuil personnalisé ------------------------------------------------------
assert.equal(resolveArticleSwipe(50, 0, 40), "photo-next", "seuil 40 : dx 50 le dépasse");
assert.equal(resolveArticleSwipe(50, 30, 60), null, "seuil 60 : les deux axes sous le seuil");

console.log("check:gestures — articleGestures (axe dominant, seuil 80, tie → vertical) : OK");
