// Check harness for src/utils/upload.ts — dependency-free, node:assert only.
// Run via `npm run check:uploads`, which first transpiles the TS util with esbuild
// into node_modules/.cache/upload-progress.mjs (imported below).
import assert from "node:assert";
import * as mod from "../node_modules/.cache/upload-progress.mjs";

const { aggregateProgress, fileToBase64, uploadMediaFile, uploadMediaWithProgress } = mod;

// --- Exported surface ------------------------------------------------------
assert.equal(typeof aggregateProgress, "function", "aggregateProgress exporté");
assert.equal(typeof fileToBase64, "function", "fileToBase64 exporté");
assert.equal(typeof uploadMediaFile, "function", "uploadMediaFile exporté");
assert.equal(typeof uploadMediaWithProgress, "function", "uploadMediaWithProgress exporté");

// --- aggregateProgress : agrégat sur tous les fichiers ----------------------
// 2 fichiers [1000, 3000] octets.
const st = aggregateProgress([1000, 3000], 0, 500, "uploading");
assert.equal(st.percent, 12.5, "courant 0, 500/1000 envoyés → 500/4000 = 12.5 %");
assert.equal(st.fileIndex, 1, "fileIndex 1-based");
assert.equal(st.fileCount, 2, "fileCount total");
assert.equal(st.phase, "uploading", "phase uploading");

assert.equal(
  aggregateProgress([1000, 3000], 1, 3000, "processing").percent,
  100,
  "dernier fichier entièrement envoyé, processing → 100 %",
);
assert.equal(
  aggregateProgress([1000, 3000], 1, 3000, "processing").phase,
  "processing",
  "phase processing",
);

assert.equal(
  aggregateProgress([1000, 3000], 1, 1500, "uploading").percent,
  62.5,
  "courant 1, 1500/3000 envoyés → (1000+1500)/4000 = 62.5 %",
);

// --- plafonnement : loaded peut excéder la taille du fichier (body base64) ---
assert.equal(
  aggregateProgress([1000, 3000], 1, 999999, "uploading").percent,
  100,
  "loaded > taille fichier (padding base64) → plafonné, jamais > 100",
);
assert.ok(
  Number.isFinite(aggregateProgress([1000, 3000], 0, 999999, "uploading").percent),
  "pas de NaN/Infinity sur dépassement",
);
assert.equal(
  aggregateProgress([1000, 3000], 0, 999999, "uploading").percent,
  25,
  "dépassement sur fichier 1 → contribution plafonnée à 1000 (25 %)",
);

// --- total nul --------------------------------------------------------------
assert.ok(
  Number.isFinite(aggregateProgress([0], 0, 0, "uploading").percent),
  "taille 0 → pas de NaN (division par zéro évitée)",
);

// --- fichier unique ---------------------------------------------------------
const single = aggregateProgress([2048], 0, 512, "uploading");
assert.equal(single.fileIndex, 1, "single file : fileIndex 1");
assert.equal(single.fileCount, 1, "single file : fileCount 1");
assert.equal(single.percent, 25, "single file : 512/2048 = 25 %");

console.log("check-upload-progress: OK");
