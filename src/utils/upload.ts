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
 * POST one file to /media/upload-media via XHR. `onProgress` receives
 * (loaded, total) body bytes while uploading. Non-2xx responses reject with
 * the backend's `message` when the body parses as JSON, a generic error
 * otherwise (e.g. an HTML 502 page from a proxy must not crash on .json()).
 */
export function uploadMediaFile(params: {
  token: string | null;
  fileBase64: string;
  fileType: string;
  isProfileImage: boolean;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<{ mediaInfo: MediaInfo }> {
  const { token, fileBase64, fileType, isProfileImage, onProgress } = params;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/media/upload-media`);
    xhr.setRequestHeader('Content-Type', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const data = typeof xhr.response === 'string' ? JSON.parse(xhr.response) : xhr.response;
        resolve({ mediaInfo: data.mediaInfo });
      } else {
        const body = typeof xhr.response === 'string' ? JSON.parse(xhr.response) : xhr.response;
        reject(new Error(body?.message || 'Failed to upload media.'));
      }
    };
    xhr.send(JSON.stringify({ fileBase64, fileType, isProfileImage }));
  });
}

/**
 * Upload `files` sequentially (order preserved) and report aggregated
 * progress through `onState`. Emits `uploading` states as bytes go out, then
 * a `processing` state once a file's body is fully sent but the server (sharp
 * / HEIC transcode) has not answered yet. Resolves with the uploaded
 * MediaInfo[] in input order.
 */
export async function uploadMediaWithProgress(
  files: File[],
  opts: { token: string | null; isProfileImage: boolean; onState: (s: UploadProgressState) => void },
): Promise<MediaInfo[]> {
  const { token, isProfileImage, onState } = opts;
  const sizes = files.map((f) => f.size);
  const results: MediaInfo[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const base64 = await fileToBase64(file);
    onState(aggregateProgress(sizes, i, 0, 'uploading'));
    const { mediaInfo } = await uploadMediaFile({
      token,
      fileBase64: base64,
      fileType: file.type,
      isProfileImage,
      onProgress: (loaded, total) => {
        // The body is ~1.33x the file (base64); aggregateProgress caps the
        // current file's contribution at its real size.
        onState(aggregateProgress(sizes, i, loaded, 'uploading'));
      },
    });
    onState(aggregateProgress(sizes, i, sizes[i], 'processing'));
    results.push(mediaInfo);
  }
  return results;
}
