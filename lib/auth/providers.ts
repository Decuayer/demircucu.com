import { z } from "zod";

/**
 * Social sign-in providers (G1). Google and LinkedIn (Supabase "linkedin_oidc") are on. Apple is
 * built but off until `AUTH_APPLE_ENABLED=true` is set on the server (an Apple Developer account
 * is needed for the Supabase provider settings): without it the button is not rendered and the
 * server refuses the provider.
 */
export const OAUTH_PROVIDERS = ["google", "linkedin_oidc", "apple"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);

export function isAppleEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTH_APPLE_ENABLED?.trim() === "true";
}

export function enabledOAuthProviders(
  env: Record<string, string | undefined> = process.env,
): OAuthProvider[] {
  return isAppleEnabled(env) ? ["google", "linkedin_oidc", "apple"] : ["google", "linkedin_oidc"];
}

export function isProviderEnabled(
  provider: OAuthProvider,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return enabledOAuthProviders(env).includes(provider);
}
