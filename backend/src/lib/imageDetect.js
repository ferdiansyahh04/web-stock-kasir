// SEC13: detect image type from magic bytes (file signature) instead of
// trusting client-supplied Content-Type. Multer hanya forward header dari
// klien — attacker bisa upload polyglot dengan mimetype 'image/jpeg'.
// Sharp memang me-reject pas decode, tapi:
//   1. Lebih cepat reject di awal sebelum spawn libvips worker.
//   2. Mencegah kasus polyglot yang valid sebagai image tapi juga valid
//      sebagai script (.gif yang juga JS, dll) — kita pastikan format
//      memang termasuk whitelist webp/jpeg/png/gif.
//
// Tidak butuh dependency tambahan; signature 4-12 byte saja sudah cukup
// untuk format yang kita support.

const SIG = [
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  { fmt: 'png',  mime: 'image/png',  test: (b) =>
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 &&
    b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A,
  },
  // JPEG: FF D8 FF
  { fmt: 'jpeg', mime: 'image/jpeg', test: (b) =>
    b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF,
  },
  // GIF: "GIF87a" atau "GIF89a"
  { fmt: 'gif',  mime: 'image/gif',  test: (b) =>
    b.length >= 6 &&
    b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61,
  },
  // WebP: "RIFF....WEBP"
  { fmt: 'webp', mime: 'image/webp', test: (b) =>
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
];

/**
 * Detect image format from buffer's magic bytes.
 * @param {Buffer} buffer
 * @returns {{ fmt: string, mime: string } | null} null kalau format tidak dikenali.
 */
export function detectImage(buffer) {
  if (!buffer || buffer.length < 3) return null;
  for (const s of SIG) {
    if (s.test(buffer)) return { fmt: s.fmt, mime: s.mime };
  }
  return null;
}

/**
 * Validate image upload: cek magic bytes vs whitelist + (opsional) compare
 * ke mimetype yang di-claim di header.
 *
 * @returns {{ ok: true, fmt: string, mime: string } | { ok: false, reason: string }}
 */
export function validateImageUpload(buffer, claimedMime = null) {
  const detected = detectImage(buffer);
  if (!detected) {
    return { ok: false, reason: 'Format gambar tidak dikenali (hanya jpeg/png/webp/gif)' };
  }
  // Kalau klien klaim mimetype berbeda total, log saja — jangan reject hanya
  // karena claim salah, yang penting magic bytes valid.
  return { ok: true, fmt: detected.fmt, mime: detected.mime, claimedMime };
}
