"use client";

import type { ComponentType, SVGProps } from "react";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Apple } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GoogleIcon, LinkedinIcon } from "@/components/icons";
import { startOAuthSignIn } from "@/app/actions/auth";
import type { OAuthProvider } from "@/lib/auth/providers";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { navigateTo } from "@/lib/react/navigate";
import { FormAlert } from "@/components/auth/form-parts";

const PROVIDERS: Record<
  OAuthProvider,
  { name: string; icon: ComponentType<SVGProps<SVGSVGElement>>; iconClass?: string }
> = {
  google: { name: "Google", icon: GoogleIcon },
  linkedin_oidc: { name: "LinkedIn", icon: LinkedinIcon, iconClass: "text-[#0A66C2]" },
  apple: { name: "Apple", icon: Apple },
};

/**
 * One button per enabled provider. Sign-in and sign-up are the same flow: the server action
 * returns the provider page, and `next` (validated on the server) survives the round trip.
 */
export function SocialButtons({ providers }: { providers: OAuthProvider[] }) {
  const t = useTranslations("auth.social");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const errorMessage = useActionErrorMessage();
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const start = (provider: OAuthProvider) => {
    setBusy(provider);
    setError(null);
    startTransition(async () => {
      const res = await startOAuthSignIn(provider, locale, searchParams.get("next") ?? undefined);
      if (res.error || !res.url) {
        setError(errorMessage(res.error));
        setBusy(null);
        return;
      }
      // Stays busy: the browser is leaving for the provider.
      navigateTo(res.url);
    });
  };

  return (
    <div className="space-y-3" data-testid="social-sign-in">
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        {t("or")}
        <span className="h-px flex-1 bg-border" />
      </div>
      {error && <FormAlert tone="error">{error}</FormAlert>}
      <div className="grid gap-2">
        {providers.map((provider) => {
          const { name, icon: Icon, iconClass } = PROVIDERS[provider];
          return (
            <Button
              key={provider}
              type="button"
              variant="outline"
              className="w-full"
              disabled={busy !== null}
              aria-busy={busy === provider}
              onClick={() => start(provider)}
            >
              <Icon aria-hidden className={`h-4 w-4 ${iconClass ?? ""}`} />
              {t("continueWith", { provider: name })}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
