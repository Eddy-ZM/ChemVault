// Detect accidental damage, including altered but still valid Base64. This
// is not a signature. Schema, source and structure checks remain mandatory.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let x = i;
  for (let bit = 0; bit < 8; bit++) x = (x >>> 1) ^ ((x & 1) ? 0xedb88320 : 0);
  return x;
});

export function crc32(bytes) {
  let value = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) value = table[(value ^ bytes[i]) & 255] ^ (value >>> 8);
  return ((value ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}
