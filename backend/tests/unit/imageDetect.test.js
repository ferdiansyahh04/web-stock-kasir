// Unit test untuk detector magic bytes (SEC13).
import { describe, it, expect } from 'vitest';
import { detectImage, validateImageUpload } from '../../src/lib/imageDetect.js';

const PNG_HEAD  = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0]);
const JPEG_HEAD = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0]);
const GIF87     = Buffer.from('GIF87a' + '\0\0', 'binary');
const GIF89     = Buffer.from('GIF89a' + '\0\0', 'binary');
const WEBP      = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
const TXT       = Buffer.from('hello world');
const HTML      = Buffer.from('<html><script>alert(1)</script></html>');

describe('detectImage', () => {
  it('mengenali PNG', () => {
    expect(detectImage(PNG_HEAD)).toEqual({ fmt: 'png', mime: 'image/png' });
  });
  it('mengenali JPEG', () => {
    expect(detectImage(JPEG_HEAD)).toEqual({ fmt: 'jpeg', mime: 'image/jpeg' });
  });
  it('mengenali GIF87a dan GIF89a', () => {
    expect(detectImage(GIF87)?.fmt).toBe('gif');
    expect(detectImage(GIF89)?.fmt).toBe('gif');
  });
  it('mengenali WebP', () => {
    expect(detectImage(WEBP)?.fmt).toBe('webp');
  });
  it('reject text plain', () => {
    expect(detectImage(TXT)).toBeNull();
  });
  it('reject HTML/script polyglot', () => {
    expect(detectImage(HTML)).toBeNull();
  });
  it('reject buffer pendek / null', () => {
    expect(detectImage(null)).toBeNull();
    expect(detectImage(Buffer.alloc(0))).toBeNull();
    expect(detectImage(Buffer.from([0xFF, 0xD8]))).toBeNull(); // jpeg butuh 3 byte
  });
});

describe('validateImageUpload', () => {
  it('ok untuk image valid', () => {
    const r = validateImageUpload(PNG_HEAD, 'image/png');
    expect(r.ok).toBe(true);
    expect(r.fmt).toBe('png');
  });
  it('reject kalau magic bytes tidak match (klaim mime tidak dipercaya)', () => {
    const r = validateImageUpload(HTML, 'image/jpeg');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/format/i);
  });
});
