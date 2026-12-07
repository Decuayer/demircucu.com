import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { assertPreviewIsolation } from "./lib/env/preview-guard";
import {
  buildPdfWorkerHeaders,
  buildSecurityHeaders,
  PDF_WORKER_PATH,
} from "./lib/security/headers";
import { buildImagesConfig } from "./lib/media/image-config";

// A Preview build configured with production Supabase credentials fails here, before it can
// prerender pages from (or deploy against) production data.
assertPreviewIsolation();

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const headerOptions = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev: process.env.NODE_ENV === "development",
  isPreview: process.env.VERCEL_ENV === "preview",
  appUrl: process.env.NEXT_PUBLIC_APP_URL,
};
const securityHeaders = buildSecurityHeaders(headerOptions);

const nextConfig: NextConfig = {
  reactCompiler: true,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Integrity hashes on script tags; the CSP cannot use nonces with a static shell.
    sri: { algorithm: "sha256" },
    // One database connection per build worker (lib/db/pool-config.ts); bound the pages each
    // worker renders concurrently so they queue on that connection instead of timing out.
    staticGenerationMaxConcurrency: 4,
  },
  turbopack: {
    resolveAlias: {
      // pdf.js 6's modern build calls brand-new built-ins (Map#getOrInsertComputed, ...) without
      // polyfills; browsers that lack them crash the PDF viewer and with it the whole page. The
      // legacy build of the same version bundles the polyfills (worker: copy-pdfjs-assets.mjs).
      "pdfjs-dist": "pdfjs-dist/legacy/build/pdf.mjs",
      "pdfjs-dist/web/pdf_viewer.mjs": "pdfjs-dist/legacy/web/pdf_viewer.mjs",
    },
  },
  images: buildImagesConfig(process.env.NEXT_PUBLIC_SUPABASE_URL),
  // Open Graph images read the Geist TTF files at runtime (lib/seo/og.tsx).
  outputFileTracingIncludes: { "/**/opengraph-image*": ["./assets/fonts/*.ttf"] },
  async redirects() {
    // The likes page became a section of the profile (G10); 308 keeps old links and bookmarks.
    return [
      {
        source: "/:locale(tr|en)/profile/likes",
        destination: "/:locale/profile/activity",
        permanent: true,
      },
      // Short addresses people type or share; the pages live under /auth.
      {
        source: "/:locale(tr|en)/:page(login|register)",
        destination: "/:locale/auth/:page",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Later entries override earlier ones for the same header: only the pdf.js worker may
      // compile WebAssembly (lib/security/headers.ts, PDF_WORKER_PATH).
      { source: PDF_WORKER_PATH, headers: buildPdfWorkerHeaders(headerOptions) },
    ];
  },
};

export default withNextIntl(nextConfig);
