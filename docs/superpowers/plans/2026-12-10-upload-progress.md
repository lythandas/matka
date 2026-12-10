# Barre de progression d'upload — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Barre de progression réelle (octets envoyés) agrégée pendant l'upload des médias, sur les 3 surfaces d'upload, mobile et desktop.

**Architecture:** Un driver partagé `uploadMediaWithProgress` dans `src/utils/upload.ts` (FileReader → base64 → XHR JSON, un fichier à la fois, émission d'un état de progression agrégé). Un composant `UploadProgressBar` rend la barre + libellé. Les 3 surfaces (CreatePostFormContent, EditPostDialog desktop+mobile, ManageAccountDialog) remplacent leur boucle d'upload dupliquée par le driver et leur texte figé par le composant. La logique pure d'agrégation est vérifiée par un check script `check:uploads` dans le style des checks existants (`check:thumbs` etc.).

**Tech Stack:** React 18, XHR (`xhr.upload.onprogress`), `@radix-ui/react-progress` (`src/components/ui/progress.tsx`, déjà présent), i18next (4 locales dans `public/locales/{en,fr,de,es}/translation.json`).

**Spec:** `docs/superpowers/specs/2026-12-10-upload-progress-design.md`

## Global Constraints

- Pas de vitesse ni de temps restant — uniquement la progression (directive utilisateur).
- Progression agrégée : une seule barre sur le total d'octets, pas une barre par fichier.
- Corps de requête inchangé : JSON `{ fileBase64, fileType, isProfileImage }` vers `POST ${API_BASE_URL}/media/upload-media` avec `Authorization: Bearer ${token}` — aucun changement backend.
- Comportement identique desktop/mobile ; les deux blocs d'UI d'upload de EditPostDialog (desktop ~l.638, mobile ~l.399) et ceux de CreatePostFormContent / ManageAccountDialog sont traités.
- Gate typecheck : `npx tsc -p tsconfig.app.json --noEmit` (le `tsc` racine est pollué par le bruit TS6306/6310).
- Aucun nouveau runtime dep (XHR et radix-progress existent déjà).

## Review Focus

- Corps entièrement parti mais réponse pas encore arrivée (transcode sharp/HEIC côté serveur) → phase `processing`, barre pleine, jamais de retour à 0 ni de blocage visuel.
- Un `onprogress` dont `total` vaut 0 (indéterminé, vieux navigateurs) → ne doit pas produire NaN/Infinity dans le pourcentage.
- Échec d'upload au milieu d'une série (fichier 3/5 en erreur) → erreur affichée comme aujourd'hui (showError), état remis à null, fichiers sélectionnés nettoyés.
- Réponse non-JSON sur erreur (ex. 502 HTML d'un proxy) → ne doit pas crasher sur `response.json()`, message d'erreur générique.
- `isProfileImage: true` (ManageAccountDialog) → même barre, même driver, seule la réponse utilisée diffère (`mediaInfo.urls.medium`).

---

### Task 1: Driver d'upload + logique d'agrégation + check script

**Files:**
- Create: `src/utils/upload.ts`
- Create: `scripts/check-upload-progress.mjs`
- Modify: `package.json` (script `check:uploads`)

**Interfaces:**
- Produces:
  ```ts
  // src/utils/upload.ts
  export interface UploadProgressState {
    phase: 'uploading' | 'processing';
    percent: number;      // 0-100, agrégé sur tous les fichiers
    fileIndex: number;    // 1-based
    fileCount: number;
  }
  export function aggregateProgress(
    sizes: number[],           // tailles de tous les fichiers, en octets
    currentIndex: number,      // 0-based
    loaded: number,            // octets envoyés du fichier courant
    phase: 'uploading' | 'processing',
  ): UploadProgressState;
  export function fileToBase64(file: File): Promise<string>;   // sans le préfixe data:
  export function uploadMediaFile(params: {
    fileBase64: string; fileType: string; isProfileImage: boolean;
    signal?: { aborted: boolean };   // non requis — garder simple, pas d'abort
    onProgress?: (loaded: number, total: number) => void;
  }): Promise<{ mediaInfo: MediaInfo }>;   // token/API_BASE_URL lus du module comme dans les surfaces actuelles
  export async function uploadMediaWithProgress(
    files: File[],
    opts: { isProfileImage: boolean; onState: (s: UploadProgressState) => void },
  ): Promise<MediaInfo[]>;
  ```

- [ ] **Step 1: Écrire le check script (échec d'abord)**

`scripts/check-upload-progress.mjs` sur le modèle de `scripts/check-thumb-urls.mjs` (esbuild → import du module → assertions → exit 1). Cas à pinner :
  - agrégat 2 fichiers [1000, 3000], courant index 0, loaded 500, uploading → `{percent: 12.5, fileIndex: 1, fileCount: 2}` ;
  - courant index 1, loaded 3000 (fini), processing → percent 100, phase processing ;
  - courant index 1, loaded 1500, uploading → percent 62.5 ;
  - `loaded` > taille du fichier (padding base64 du body > taille fichier) → percent plafonné à la part du fichier, jamais > 100 ni NaN ;
  - total = 0 (un seul fichier de 0 octet) → percent 0, pas de NaN ;
  - single file : fileIndex 1, fileCount 1.
  (Les tailles sont celles des `File`, mais `loaded` compte le body JSON base64 ~1.33x plus gros : plafonner la contribution du fichier courant à sa taille est le comportement voulu.)

- [ ] **Step 2: Lancer et vérifier l'échec**

Run: `npm run check:uploads` (après avoir ajouté le script package.json)
Expected: FAIL — module `src/utils/upload.ts` introuvable.

- [ ] **Step 3: Implémenter `src/utils/upload.ts`**

  - `aggregateProgress` : contribution du courant = `Math.min(loaded, sizes[currentIndex])` ; percent = `(somme des tailles des fichiers < currentIndex + contribution) / somme totale * 100` ; phase processing si passée.
  - `uploadMediaFile` : XHR (pas fetch), `xhr.upload.onprogress` → `onProgress(e.loaded, e.total)`, responseType json, headers identiques au fetch actuel ; statut non-2xx → reject avec `message` du JSON si parsable, sinon message générique.
  - `uploadMediaWithProgress` : boucle séquentielle (ordre conservé) : `fileToBase64` → émettre uploading 0 → XHR avec onProgress → émettre aggregate uploading → à la fin du body émettre processing → response → mediaInfo suivant. Retourne les `MediaInfo[]` dans l'ordre.
  - Import `API_BASE_URL` et `token` : les surfaces lisent `token` du `useAuth`/store — passer `token` en paramètre de `uploadMediaWithProgress`/`uploadMediaFile` plutôt que lecture module (adapter la signature ci-dessus : `token: string` dans les params).

- [ ] **Step 4: Lancer et vérifier le succès**

Run: `npm run check:uploads`
Expected: PASS.

- [ ] **Step 5: Commit**

`feat: shared upload driver with aggregated progress state`

### Task 2: Composant UploadProgressBar + clés i18n

**Files:**
- Create: `src/components/UploadProgressBar.tsx`
- Modify: `public/locales/{en,fr,de,es}/translation.json`

**Interfaces:**
- Consumes: `UploadProgressState` de Task 1.
- Produces: `export function UploadProgressBar({ state }: { state: UploadProgressState })` — aucun state interne.

- [ ] **Step 1: Clés i18n** — sous `common` :
  - `uploadFileOf` : fr `Média {{current}}/{{total}}`, en `Media {{current}}/{{total}}`, de `Medium {{current}}/{{total}}`, es `Medio {{current}}/{{total}}` ;
  - `processingMedia` : fr `Traitement…`, en `Processing…`, de `Verarbeitung…`, es `Procesando…`.
  (Rappel : ne pas toucher aux clés `uploading`/`uploadingMedia` existantes.)

- [ ] **Step 2: Composant** — `<Progress value={state.percent} />` (radix existant) + libellé : `phase === 'processing'` → `t('common.processingMedia')` ; sinon `${Math.round(state.percent)} %`, précédé de `t('common.uploadFileOf', …)` seulement si `fileCount > 1`. Même markup desktop/mobile (une seule implémentation). Classe de largeur cohérente avec le champ média de chaque surface (`w-full` dans le bloc existant).

- [ ] **Step 3: Vérifier** — `npx tsc -p tsconfig.app.json --noEmit` propre.

- [ ] **Step 4: Commit** `feat: upload progress bar component`

### Task 3: Câbler CreatePostFormContent

**Files:**
- Modify: `src/components/CreatePostFormContent.tsx` (uploadMediaToServer ~l.75-123, blocs UI isUploadingMedia)

**Interfaces:**
- Consumes: `uploadMediaWithProgress`, `UploadProgressBar`, `UploadProgressState`.

- [ ] **Step 1: Remplacer la boucle** — state `uploadProgress: UploadProgressState | null` ; `uploadMediaToServer` devient : try → `uploadMediaWithProgress(validFiles, { isProfileImage: false, token, onState: setUploadProgress })` → mêmes effets de succès (`setUploadedMediaItems`, `setSelectedFiles([])`, `showSuccess`) ; catch → showError identique, `setSelectedFiles([])` ; finally → `setIsUploadingMedia(false)`, `setUploadProgress(null)`.
- [ ] **Step 2: Rendu** — chaque bloc `isUploadingMedia && <p>…uploadingMedia…</p>` remplacé par `isUploadingMedia && uploadProgress && <UploadProgressBar state={uploadProgress} />`.
- [ ] **Step 3: Vérifier** — tsc gate + `npm run check:uploads` + lint.
- [ ] **Step 4: Commit** `feat: upload progress in post creation form`

### Task 4: Câbler EditPostDialog (desktop + mobile)

**Files:**
- Modify: `src/components/EditPostDialog.tsx` (uploadMediaToServer ~l.75-125, blocs ~l.398 et ~l.628-640)

**Interfaces:** idem Task 3 (les deux variantes d'UI, mobile et desktop, reçoivent la même barre).

- [ ] **Step 1-4:** identiques à Task 3, appliqués aux DEUX blocs (mobile l.399 et desktop l.631-639), succès via `setCurrentMediaItems`/`setNewlySelectedFiles`/`setLocalPreviewUrls`. Commit `feat: upload progress in post edit dialog`.

### Task 5: Câbler ManageAccountDialog (image de profil)

**Files:**
- Modify: `src/components/ManageAccountDialog.tsx` (uploadImageToServer ~l.85-131, bloc ~l.298-304 et l.321)

**Interfaces:** idem Task 3, `isProfileImage: true`, réponse → `data.mediaInfo.urls.medium || data.mediaInfo.urls.original`.

- [ ] **Step 1-4:** idem Task 3. Commit `feat: upload progress for profile image`.

### Task 6: Gates + test live

- [ ] `npx tsc -p tsconfig.app.json --noEmit`, `npm run lint`, tous les `npm run check:*` (y compris `check:uploads`).
- [ ] Test live via la stack docker locale `http://localhost:8080` (règle projet #215) : upload multi-photos (create + edit), upload image de profil, desktop et mobile — la barre avance, « traitement… » apparaît après 100 % sur un HEIC (transcode ~1 s). Grosses photos (> 5 Mo) pour voir la progression réelle.
- [ ] Commit final éventuel (fixes) + mise à jour d'`agents.md` (règle 12).

## Self-review

Couverture spec : barre réelle XHR (T1), agrégée + photo 2/5 (T1/T2), pas de vitesse/ETA (T2, aucun rendu de ce type), processing à 100 % (T1/T2), 3 surfaces (T3-5), vidéos couvertes (même driver). Approches écartées dans le spec. Types cohérents entre tâches (`UploadProgressState` défini en T1, consommé en T2-5). Proportion : plan ~2x le spec, tâches petites.
