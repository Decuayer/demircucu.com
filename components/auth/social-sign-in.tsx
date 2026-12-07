import { Suspense } from "react";
import { connection } from "next/server";
import { enabledOAuthProviders } from "@/lib/auth/providers";
import { SocialButtons } from "@/components/auth/social-buttons";

/**
 * Social sign-in buttons of the login and register pages (G1).
 *
 * The page shell is prerendered at build time (Cache Components), so a flag read there would be
 * frozen until the next build. The flags are read here instead, per request, in a dynamic hole of
 * the static shell: switching `AUTH_*_ENABLED` in Vercel takes effect after a redeploy of the same
 * build (env changes always need one) without a rebuild, and the rest of the page stays static.
 */
export function SocialSignIn() {
  return (
    <Suspense fallback={null}>
      <RuntimeSocialButtons />
    </Suspense>
  );
}

async function RuntimeSocialButtons() {
  await connection();
  const providers = enabledOAuthProviders();
  if (providers.length === 0) return null;
  return <SocialButtons providers={providers} />;
}
