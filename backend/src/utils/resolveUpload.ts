import fs from 'fs/promises';
import path from 'path';
import { UPLOADS_PATH } from '../config';

/**
 * Extension-tolerant upload file resolution.
 *
 * Legacy media rows (uploaded by the pre-extension naming scheme) store URLs
 * without a file extension — `/uploads/<uuid>-original` — while every file on
 * disk has one (`<uuid>-original.jpg`). Exact-name lookups 404 on those rows,
 * which used to cascade into thumbnail→original→placeholder request storms.
 *
 * `resolveUploadFile` tries the exact name first, then the name with each
 * common media extension appended, and returns the first file that exists.
 */

const FALLBACK_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'];

export interface ResolvedUpload {
  /** Absolute path of the file on disk. */
  filePath: string;
  /** File name as it exists on disk (may carry an appended extension). */
  fileName: string;
  /** Lowercased extension without dot ('' when the file has none). */
  ext: string;
}

export async function resolveUploadFile(name: string): Promise<ResolvedUpload | null> {
  const candidates = [name];
  if (!path.extname(name)) {
    candidates.push(...FALLBACK_EXTENSIONS.map((ext) => `${name}${ext}`));
  }

  for (const candidate of candidates) {
    const filePath = path.join(UPLOADS_PATH, candidate);
    try {
      const stat = await fs.stat(filePath);
      if (stat.isFile()) {
        return { filePath, fileName: candidate, ext: path.extname(candidate).slice(1).toLowerCase() };
      }
    } catch {
      // Candidate does not exist — try the next one.
    }
  }
  return null;
}
