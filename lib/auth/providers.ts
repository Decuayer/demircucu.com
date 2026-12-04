import { z } from "zod";

/**
 * Social sign-in providers (G1). Each one is off until its server flag is "true", set once the
 * provider is configured in the Supabase panel (docs/auth-setup.md): without the flag the button
 * is not rendered and the server refuses the provider.
 *
 *   AUTH_GOOGLE_ENABLED    Google
 *   AUTH_LINKEDIN_ENABLED  LinkedIn (Supabase "linkedin_oidc")
 *   AUTH_APPLE_ENABLED     Apple (needs an Apple Developer account)
 */
export const OAUTH_PROVIDERS = ["google", "linkedin_oidc", "apple"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);

export const PROVIDER_FLAGS: Readonly<Record<OAuthProvider, string>> = {
  google: "AUTH_GOOGLE_ENABLED",
  linkedin_oidc: "AUTH_LINKEDIN_ENABLED",
  apple: "AUTH_APPLE_ENABLED",
};

type Env = Record<string, string | undefined>;

export function isProviderEnabled(provider: OAuthProvider, env: Env = process.env): boolean {
  return env[PROVIDER_FLAGS[provider]]?.trim() === "true";
}

export function enabledOAuthProviders(env: Env = process.env): OAuthProvider[] {
  return OAUTH_PROVIDERS.filter((provider) => isProviderEnabled(provider, env));
}
