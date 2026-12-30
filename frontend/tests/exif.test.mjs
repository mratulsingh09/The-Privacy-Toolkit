import assert from 'node:assert/strict';
import test from 'node:test';
import { readMeta } from '../src/lib/exif.js';

const bytes = (...parts) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
const u16 = (n) => [n & 255, n >> 8];
const u32 = (n) => [...u16(n & 65535), ...u16(n >>> 16)];
// A TIFF block with one text tag.
const tiff = (tag, words) => bytes('II', u16(42), u32(8), u16(1), u16(tag), u16(2), u32(words.length + 1), u32(26), u32(0), `${words}\0`);
const jpeg = (exif) => {
  const body = exif ? bytes('Exif\0\0', exif) : bytes();
  return new Blob([bytes([0xff, 0xd8], exif ? bytes([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255], body) : [], [0xff, 0xdb, 0, 3, 0, 0xff, 0xd9], Buffer.alloc(64))]);
};
const webp = (name, data) => {
  const chunk = name ? bytes(name, u32(data.length), data, data.length % 2 ? [0] : []) : bytes();
  const rest = bytes('WEBP', 'VP8 ', u32(4), [0, 0, 0, 0], chunk);
  return new Blob([bytes('RIFF', u32(rest.length), rest)]);
};
const ARTIST = 0x013b, MAKE = 0x010f;

test('a photo that only holds a name is not called clean', async () => {
  assert.deepEqual(await readMeta(jpeg(tiff(ARTIST, 'Asha Example'))), { Author: 'Asha Example' });
});
test('a WEBP is read too', async () => {
  assert.deepEqual(await readMeta(webp('EXIF', tiff(MAKE, 'Camera Co'))), { 'Camera Make': 'Camera Co' });
  assert.deepEqual(await readMeta(webp('EXIF', bytes('Exif\0\0', tiff(MAKE, 'Camera Co')))), { 'Camera Make': 'Camera Co' });
  assert.deepEqual(await readMeta(webp('XMP ', bytes('<x/>'))), { 'Other Details': '1 more' });
});
test('files without metadata are clean', async () => {
  assert.deepEqual(await readMeta(jpeg()), {});
  assert.deepEqual(await readMeta(webp()), {});
});
test('a file that cannot be read is an error, not clean', async () => {
  await assert.rejects(readMeta(new Blob(['not a photo at all, only words in a file'])), /Could not check/);
});
