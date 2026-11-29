/**
 * A one-page PDF that paints with an ICC-based colour space, so pdf.js loads its colour-management
 * WebAssembly module (qcms) in the worker. The profile bytes are not a valid ICC profile: pdf.js
 * then falls back to the /Alternate space, but only after trying to compile the module, which is
 * what the Content Security Policy decides.
 */
const profile = Buffer.alloc(128, 0);

export const ICC_PDF = Buffer.concat([
  Buffer.from(
    [
      "%PDF-1.4",
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
      "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /ColorSpace << /CS0 [/ICCBased 5 0 R] >> /Font << /F1 6 0 R >> >> >> endobj",
      "4 0 obj << /Length 76 >> stream",
      "/CS0 cs 0.2 0.4 0.8 sc 20 20 260 60 re f BT /F1 18 Tf 40 120 Td (ICC colour) Tj ET",
      "endstream endobj",
      `5 0 obj << /N 3 /Alternate /DeviceRGB /Length ${profile.length} >> stream`,
      "",
    ].join("\n"),
  ),
  profile,
  Buffer.from(
    [
      "",
      "endstream endobj",
      "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
      "trailer << /Root 1 0 R >>",
      "%%EOF",
    ].join("\n"),
  ),
]);
