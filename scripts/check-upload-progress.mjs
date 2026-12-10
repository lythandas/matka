// Check harness for src/utils/upload.ts — dependency-free, node:assert only.
// Run via `npm run check:uploads`, which first transpiles the TS util with esbuild
// into node_modules/.cache/upload-progress.mjs (imported below).
import assert from "node:assert";
import * as mod from "../node_modules/.cache/upload-progress.mjs";

const { aggregateProgress, fileToBase64, uploadMediaFile, uploadMediaWithProgress, UploadError } = mod;

// --- Exported surface ------------------------------------------------------
// NB: fileToBase64 / uploadMediaFile ne sont vérifiées ici qu'en smoke
// (typeof) — leur comportement est couvert par la séquence ci-dessous via
// les seams readFile/sendFile, et par le test d'intégration contre la stack
// locale (voir agents.md).
assert.equal(typeof aggregateProgress, "function", "aggregateProgress exporté");
assert.equal(typeof fileToBase64, "function", "fileToBase64 exporté");
assert.equal(typeof uploadMediaFile, "function", "uploadMediaFile exporté");
assert.equal(typeof uploadMediaWithProgress, "function", "uploadMediaWithProgress exporté");
assert.equal(typeof UploadError, "function", "UploadError exporté");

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

console.log("aggregateProgress: OK");

// --- séquence d'émission du driver (transport injecté) ----------------------
// `readFile`/`sendFile` injectables = seams de test : le check script pilote
// la séquence uploading → processing sans XHR ni FileReader. `sendFile` est
// la signature de `uploadMediaFile` (vérifiée par smoke : typeof function).
const log = [];
const pushState = (s) => log.push({ kind: "state", ...s });
const fakeFiles = [
  { name: "a.jpg", type: "image/jpeg", size: 1000 },
  { name: "b.jpg", type: "image/jpeg", size: 3000 },
];
const mediaInfos = await uploadMediaWithProgress(fakeFiles, {
  token: "test-token",
  isProfileImage: false,
  onState: pushState,
  readFile: async () => "QUJD",
  sendFile: async (params) => {
    log.push({ kind: "send", fileType: params.fileType });
    // progression partielle puis corps entier, comme un vrai XHR
    params.onProgress?.(500, 4000);
    params.onProgress?.(4000, 4000);
    params.onBodySent?.(); // body parti → le serveur transcode encore
    await new Promise((r) => setTimeout(r, 10)); // réponse différée
    log.push({ kind: "resolved" });
    return { mediaInfo: { type: "image", urls: { original: "/uploads/f.jpg" } } };
  },
});

assert.equal(mediaInfos.length, 2, "deux mediaInfo retournés dans l'ordre");

// État initial émis AVANT toute lecture de fichier : pas de blanc entre le
// clic et la première barre (grosse photo mobile).
assert.ok(
  log[0].kind === "state" && log[0].phase === "uploading" && log[0].percent === 0
    && log[0].fileIndex === 1 && log[0].fileCount === 2,
  "état initial uploading 0/1-2 émis en premier",
);
assert.ok(
  log.findIndex((e) => e.kind === "send") > 0,
  "le send du fichier 1 arrive après l'état initial",
);

// processing émis au moment où le corps est parti, AVANT la réponse du
// serveur (le transcode sharp/HEIC doit s'afficher « Traitement… »).
const resolvedAt = log.flatMap((e, i) => (e.kind === "resolved" ? [i] : []));
assert.equal(resolvedAt.length, 2, "deux réponses de transport");
const procAt1 = log.findIndex((e) => e.kind === "state" && e.phase === "processing" && e.fileIndex === 1);
const procAt2 = log.findIndex((e) => e.kind === "state" && e.phase === "processing" && e.fileIndex === 2);
assert.ok(procAt1 !== -1 && procAt2 !== -1, "processing émis pour chaque fichier");
assert.ok(procAt1 < resolvedAt[0], "processing (fichier 1) émis avant la réponse 1");
assert.ok(procAt2 < resolvedAt[1], "processing (fichier 2) émis avant la réponse 2");
assert.ok(resolvedAt[0] < procAt2, "les fichiers restent séquentiels");
assert.equal(log[procAt1].percent, 25, "processing du fichier 1 à sa part pleine (25 %)");
assert.equal(log[procAt2].percent, 100, "processing du fichier 2 à sa part pleine (100 %)");

// Pas de retour à 0 entre deux fichiers : montée monotone.
const percents = log.filter((e) => e.kind === "state").map((e) => e.percent);
assert.ok(
  percents.every((p, i) => i === 0 || p >= percents[i - 1]),
  "progression monotone, pas de retour en arrière",
);
assert.deepEqual(
  percents,
  [0, 0, 12.5, 25, 25, 25, 37.5, 100, 100],
  "séquence d'états exacte (initial, f1 0/12.5/25+processing, f2 25/37.5/100+processing)",
);

// readFile échoue → UploadError (pas d'anglais brut remonté à l'utilisateur).
try {
  await uploadMediaWithProgress([fakeFiles[0]], {
    token: "t", isProfileImage: false, onState: () => {},
    readFile: async () => { throw new Error("boom"); },
    sendFile: async () => { throw new Error("ne doit pas être appelé"); },
  });
  assert.fail("readFile en échec doit rejeter");
} catch (e) {
  assert.ok(e instanceof UploadError, "rejet est un UploadError");
  assert.equal(e.code, "read", "code read");
  assert.equal(e.serverMessage, undefined, "pas de serverMessage pour une erreur locale");
}

console.log("uploadMediaWithProgress: OK");
