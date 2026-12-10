// Shared media upload driver: FileReader → base64 → XHR JSON (the request body
// the backend already accepts), emitting an aggregated progress state so the
// upload UI can show a single real progress bar (bytes actually sent) across
// all files. XHR is required over fetch because fetch exposes no upload
// progress events.
import { API_BASE_URL } from '../config/api';
import { MediaInfo } from '../types';

export interface UploadProgressState {
  phase: 'uploading' | 'processing';
  /** 0-100, aggregated over all files of the batch. */
  percent: number;
  /** 1-based index of the file being sent. */
  fileIndex: number;
  /** Total number of files in the batch. */
  fileCount: number;
}

/**
 * Localized-error contract between the driver and the upload surfaces: the
 * driver never hardcodes user-facing English — it reports a code, plus the
 * backend's `message` when the server sent one; the surfaces map the code to
 * a translated string and prefer `serverMessage` when present.
 */
export type UploadErrorCode = 'read' | 'network' | 'upload-failed' | 'bad-response';

export class UploadError extends Error {
  readonly code: UploadErrorCode;
  readonly serverMessage?: string;

  constructor(code: UploadErrorCode, serverMessage?: string) {
    super(serverMessage ?? code);
    this.name = 'UploadError';
    this.code = code;
    this.serverMessage = serverMessage;
  }
}

/**
 * Aggregate progress of a sequential upload. `loaded` counts request-body
 * bytes of the current file — the JSON body carries the file as base64
 * (~1.33x bigger), so the current file's contribution is capped at its real
 * size: the bar never exceeds 100% and never yields NaN. `total === 0`
 * (all files empty / indeterminate) reports 0, never NaN.
 */
export function aggregateProgress(
  sizes: number[],
  currentIndex: number,
  loaded: number,
  phase: 'uploading' | 'processing',
): UploadProgressState {
  const total = sizes.reduce((a, b) => a + b, 0);
  let done = 0;
  for (let i = 0; i < currentIndex && i < sizes.length; i++) done += sizes[i];
  done += Math.min(loaded, sizes[currentIndex] ?? 0);
  const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return { phase, percent, fileIndex: currentIndex + 1, fileCount: sizes.length };
}

/** Read a File as base64 (no data: prefix), like the previous inline code. */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result.split(',')[1]);
      else reject(new Error('Failed to read file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Parse an XHR response body without ever throwing: responseType 'json'
 * yields an object or null, but a string body (quirky proxies, old Safari)
 * must not crash the onload handler — a throw there would leave the promise
 * pending forever and the upload UI stuck.
 */
function parseBody(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export interface UploadFileParams {
  token: string | null;
  fileBase64: string;
  fileType: string;
  isProfileImage: boolean;
  /** Byte-level progress of the request body being sent. */
  onProgress?: (loaded: number, total: number) => void;
  /** Body fully sent, server still processing (sharp/HEIC transcode). */
  onBodySent?: () => void;
}

/**
 * POST one file to /media/upload-media via XHR. `onProgress` receives
 * (loaded, total) body bytes while uploading; `onBodySent` fires when the
 * body is complete but the response has not arrived — that is the window
 * where the server transcodes and the UI should show "Traitement…".
 * Non-2xx responses reject with an UploadError carrying the backend's
 * `message` when the body parses as JSON (a 502 HTML page must not crash).
 */
export function uploadMediaFile(params: UploadFileParams): Promise<{ mediaInfo: MediaInfo }> {
  const { token, fileBase64, fileType, isProfileImage, onProgress, onBodySent } = params;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/media/upload-media`);
    xhr.setRequestHeader('Content-Type', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.upload.onload = () => onBodySent?.();
    xhr.onerror = () => reject(new UploadError('network'));
    xhr.onload = () => {
      const body = parseBody(xhr.response);
      if (xhr.status >= 200 && xhr.status < 300) {
        const mediaInfo = body?.mediaInfo as MediaInfo | undefined;
        if (mediaInfo) resolve({ mediaInfo });
        else reject(new UploadError('bad-response'));
      } else {
        const message = typeof body?.message === 'string' ? body.message : undefined;
        reject(new UploadError('upload-failed', message));
      }
    };
    xhr.send(JSON.stringify({ fileBase64, fileType, isProfileImage }));
  });
}

export interface UploadBatchOptions {
  token: string | null;
  isProfileImage: boolean;
  onState: (s: UploadProgressState) => void;
  /** Test seam: file → base64 (defaults to fileToBase64). */
  readFile?: (file: File) => Promise<string>;
  /** Test seam: transport (defaults to uploadMediaFile). */
  sendFile?: (params: UploadFileParams) => Promise<{ mediaInfo: MediaInfo }>;
}

/**
 * Upload `files` sequentially (order preserved) and report aggregated
 * progress through `onState`. Emits an immediate `uploading 0` state (no
 * blank between the click and the first bar while a big photo is read),
 * `uploading` states as bytes go out, then a `processing` state the moment a
 * file's body is fully sent but the server (sharp/HEIC transcode) has not
 * answered yet. Resolves with the uploaded MediaInfo[] in input order.
 * Local failures reject with UploadError; the surfaces localize them.
 */
export async function uploadMediaWithProgress(
  files: File[],
  opts: UploadBatchOptions,
): Promise<MediaInfo[]> {
  const { token, isProfileImage, onState, readFile = fileToBase64, sendFile = uploadMediaFile } = opts;
  const sizes = files.map((f) => f.size);
  onState(aggregateProgress(sizes, 0, 0, 'uploading'));
  const results: MediaInfo[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    let fileBase64: string;
    try {
      fileBase64 = await readFile(file);
    } catch (error) {
      console.error('FileReader error:', error);
      throw new UploadError('read');
    }
    onState(aggregateProgress(sizes, i, 0, 'uploading'));
    const { mediaInfo } = await sendFile({
      token,
      fileBase64,
      fileType: file.type,
      isProfileImage,
      // The body is ~1.33x the file (base64); aggregateProgress caps the
      // current file's contribution at its real size.
      onProgress: (loaded) => onState(aggregateProgress(sizes, i, loaded, 'uploading')),
      onBodySent: () => onState(aggregateProgress(sizes, i, sizes[i], 'processing')),
    });
    results.push(mediaInfo);
  }
  return results;
}
