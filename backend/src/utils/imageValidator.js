export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

export const TRYON_OUTPUT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const MIME_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};

/**
 * Verifies leading file magic bytes match the declared image MIME type.
 */
export function matchesImageSignature(buf, mime) {
  if (!buf || buf.length < 4) return false;
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'image/avif') {
    return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

/**
 * Reads a fetch Response body up to maxBytes, cancelling the stream early if exceeded.
 */
export async function readBoundedBuffer(response, maxBytes) {
  const clHeader = response.headers?.get?.('content-length');
  if (clHeader && Number(clHeader) > maxBytes) {
    return { tooLarge: true };
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) return { tooLarge: true };
    return { tooLarge: false, buffer: Buffer.from(ab) };
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { tooLarge: true };
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock?.();
  }
  return { tooLarge: false, buffer: Buffer.concat(chunks) };
}

/**
 * Enforces an image MIME allowlist, byte limit, and magic-byte signature on a fetch Response.
 */
export async function validateAndReadRasterImage(
  response,
  { maxBytes = 5 * 1024 * 1024, allowedMimeTypes = ALLOWED_IMAGE_MIME_TYPES } = {}
) {
  const rawCt = (response.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!allowedMimeTypes.has(rawCt)) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      error: 'Unsupported image content type (SVG and non-image payloads are blocked)',
    };
  }

  const readRes = await readBoundedBuffer(response, maxBytes);
  if (readRes.tooLarge) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: `Image exceeds maximum allowed ${maxMb} MB size`,
    };
  }

  if (!matchesImageSignature(readRes.buffer, rawCt)) {
    return {
      ok: false,
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      error: 'Image binary content does not match declared MIME type',
    };
  }

  const normalizedMime = rawCt === 'image/jpg' ? 'image/jpeg' : rawCt;
  return {
    ok: true,
    buffer: readRes.buffer,
    mimeType: normalizedMime,
    ext: MIME_TO_EXTENSION[normalizedMime] || 'png',
  };
}
