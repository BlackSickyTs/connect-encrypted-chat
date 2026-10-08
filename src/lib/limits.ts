// Upload rules shared by every place a user can attach a file.
export const MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB

/** Returns an error message when the file is too large, otherwise null. */
export function fileTooLarge(f: { size: number }): string | null {
  return f.size >= MAX_FILE_BYTES ? "Files must be smaller than 3 MB" : null;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/i;
/** First web link in a message, used for link previews. */
export function firstLink(text?: string | null): string | null {
  const m = text?.match(URL_RE);
  return m ? m[0] : null;
}
