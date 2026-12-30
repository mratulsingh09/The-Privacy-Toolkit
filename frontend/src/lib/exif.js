// On-device metadata read + scrub. The photo never leaves the browser.
import exifr from 'exifr';

// exifr can't open WEBP, but the Exif part inside one is an ordinary TIFF block that it can read.
function webpParts(buf) {
  const v = new DataView(buf);
  const id = (at) => String.fromCharCode(...new Uint8Array(buf, at, 4));
  if (buf.byteLength < 12 || id(0) !== 'RIFF' || id(8) !== 'WEBP') return null;
  const parts = {};
  for (let at = 12; at + 8 <= buf.byteLength;) {
    const size = v.getUint32(at + 4, true);
    parts[id(at)] = buf.slice(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  return parts;
}

const READ = { tiff: true, gps: true, exif: true, xmp: true, iptc: true, ihdr: false };

async function readTags(file) {
  const buf = await file.arrayBuffer();
  const webp = webpParts(buf);
  if (!webp) return exifr.parse(buf, READ);
  let tiff = webp.EXIF;
  if (tiff && String.fromCharCode(...new Uint8Array(tiff, 0, 4)) === 'Exif') tiff = tiff.slice(6);
  const t = tiff ? await exifr.parse(tiff, READ) : undefined;
  return webp['XMP '] ? { ...t, xmp: true } : t;
}

const SHOWN = [
  'latitude', 'longitude', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef',
  'DateTimeOriginal', 'Make', 'Model', 'Software',
  'Artist', 'Copyright', 'ImageDescription', 'Caption', 'BodySerialNumber', 'SerialNumber', 'LensSerialNumber',
];

/** What the photo says, by the names the report shows. {} = the file holds no metadata. Throws if it can't be read. */
export async function readMeta(file) {
  let t;
  try { t = await readTags(file); } catch { throw new Error('Could not check this file for hidden details.'); }
  if (!t) return {};
  const m = {};
  if (t.latitude != null && t.longitude != null) {
    m.Latitude = t.latitude.toFixed(6);
    m.Longitude = t.longitude.toFixed(6);
  } else if (t.GPSLatitude || t.GPSLongitude) m['GPS Info'] = 'Incomplete or corrupt';
  const d = t.DateTimeOriginal;
  if (d instanceof Date && !Number.isNaN(d.getTime())) {
    const p = (n) => String(n).padStart(2, '0');
    m['Date Taken'] = `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  if (t.Make) m['Camera Make'] = String(t.Make).trim();
  if (t.Model) m['Camera Model'] = String(t.Model).trim();
  if (t.Software) m.Software = String(t.Software).trim();
  if (t.Artist) m.Author = String(t.Artist).trim();
  if (t.Copyright) m.Copyright = String(t.Copyright).trim();
  const caption = t.ImageDescription || t.Caption;
  if (caption) m.Caption = String(caption).trim();
  const serial = t.BodySerialNumber || t.SerialNumber || t.LensSerialNumber;
  if (serial) m['Serial Number'] = String(serial).trim();
  // Never call a file clean while something is left in it.
  const more = Object.keys(t).filter((k) => !SHOWN.includes(k)).length;
  if (more) m['Other Details'] = `${more} more`;
  return m;
}

/**
 * Redraw the pixels onto a canvas and re-encode: nothing but pixels survives.
 * createImageBitmap applies EXIF orientation, so rotated phone photos stay upright.
 * ponytail: JPEG/WEBP re-encode at q=0.95 loses a little quality; byte-level segment
 * stripping keeps it exact if anyone notices.
 */
export async function scrub(file) {
  const type = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/png';
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, type, 0.95));
  if (!blob) throw new Error('Could not re-encode this image.');
  return blob;
}
