// Check harness for src/utils/postHash.ts — dependency-free, node:assert only.
// Run via `npm run check:deeplinks`, which first transpiles the TS util with
// esbuild into node_modules/.cache/post-hash.mjs (imported below).
const assert = (await import("node:assert")).default;
const { parsePostHash, buildPostHash, postAnchorId, pickTopVisibleCard } =
  await import("../node_modules/.cache/post-hash.mjs");

// ---------- parsePostHash : shapes valides ----------
assert.deepEqual(parsePostHash("#post=abc-123"), { kind: "post", postId: "abc-123" });
assert.deepEqual(parsePostHash("#at=xyz"), { kind: "at", postId: "xyz" });

// ---------- parsePostHash : shapes invalides -> null ----------
assert.equal(parsePostHash("#post="), null);          // id vide
assert.equal(parsePostHash("#at="), null);            // id vide
assert.equal(parsePostHash("#Post=abc"), null);       // case
assert.equal(parsePostHash("#comment"), null);        // fragment étranger
assert.equal(parsePostHash(""), null);                // pas de hash
assert.equal(parsePostHash("post=abc"), null);        // sans #
assert.equal(parsePostHash("#post=abc&x=1"), null);   // suffixe non prévu

// ---------- buildPostHash ----------
assert.equal(buildPostHash("post", "abc"), "#post=abc");
assert.equal(buildPostHash("at", "abc"), "#at=abc");

// ---------- postAnchorId ----------
assert.equal(postAnchorId("abc"), "post-abc");

// ---------- pickTopVisibleCard ----------
assert.equal(pickTopVisibleCard(new Map([["a", 0.9], ["b", 0.4]])), "a");
assert.equal(pickTopVisibleCard(new Map([["a", 0], ["b", 0]])), null);   // tous nuls
assert.equal(pickTopVisibleCard(new Map()), null);                       // vide
assert.equal(pickTopVisibleCard(new Map([["a", 0.3], ["b", 0.3]])), "a"); // égalité -> première insertion

console.log("postHash: ok");
