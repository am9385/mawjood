// A photo from the browser (data URL) -> { type, ext, bytes }, or null when it is not a real JPEG, PNG or WebP of up to 3 MB.
const KINDS = {
  jpeg: { ext: 'jpg', ok: b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
  png: { ext: 'png', ok: b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 },
  webp: { ext: 'webp', ok: b => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 },
};
export const MAX_BYTES = 3_000_000;

export function parseImage(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl ?? ''));
  if (!m || m[2].length > MAX_BYTES * 4 / 3) return null;
  let bytes;
  try { bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)); } catch { return null; }
  const kind = KINDS[m[1]];
  return kind.ok(bytes) ? { type: `image/${m[1]}`, ext: kind.ext, bytes } : null;
}
