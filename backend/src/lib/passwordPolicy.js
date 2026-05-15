// SEC7: Password policy.
//
// Requirements (industri minimum 2026):
//   - panjang min 8, max 72 (bcrypt limit)
//   - mengandung minimal 1 huruf
//   - mengandung minimal 1 angka
//   - tidak boleh sama dengan username (case-insensitive)
//   - tidak boleh password umum 100-besar (light list inline supaya tidak
//     butuh dependency tambahan)
//
// Threshold sengaja moderat: kasir di toko Indonesia banyak yg tidak terbiasa
// karakter spesial. Letter + digit cukup untuk menaikkan entropi dari ~28 bit
// (numeric-only 6 char) ke ~47 bit (mixed 8 char).

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', 'qwerty', 'qwerty123',
  '12345678', '123456789', '1234567890', 'abc12345', 'admin123',
  'iloveyou', 'welcome1', 'letmein123', 'monkey123', 'dragon123',
  'password!', 'pass1234', 'kasir123', 'kasir1234', 'admin1234',
  'rahasia1', 'rahasia123', 'p@ssw0rd', 'p@ssword1', 'qwertyuiop',
]);

const LETTER_RE = /[A-Za-z]/;
const DIGIT_RE = /[0-9]/;

/**
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function validatePassword(password, { username = '' } = {}) {
  if (typeof password !== 'string') {
    return { ok: false, reason: 'Password tidak valid' };
  }
  if (password.length < 8) {
    return { ok: false, reason: 'Password minimal 8 karakter' };
  }
  if (password.length > 72) {
    return { ok: false, reason: 'Password maksimal 72 karakter' };
  }
  if (!LETTER_RE.test(password)) {
    return { ok: false, reason: 'Password harus mengandung huruf' };
  }
  if (!DIGIT_RE.test(password)) {
    return { ok: false, reason: 'Password harus mengandung angka' };
  }
  if (username && password.toLowerCase() === String(username).toLowerCase()) {
    return { ok: false, reason: 'Password tidak boleh sama dengan username' };
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, reason: 'Password terlalu umum, pilih yang lebih kuat' };
  }
  return { ok: true };
}
