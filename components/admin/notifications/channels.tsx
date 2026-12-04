"use client";

import type { ChannelView } from "@/lib/notifications/config";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  clearNotificationChannel,
  saveNotificationChannel,
  setNotificationChannelEnabled,
  testNotificationChannel,
} from "@/app/actions/notifications";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

/**
 * SMS or WhatsApp through Twilio (G6). Credentials are written once and never shown again
 * (only their last characters); saving starts a new configuration version, which must pass a
 * test send before the channel can be switched on.
 */
export function ChannelForm({ view }: { view: ChannelView }) {
  const t = useTranslations("adminNotifications");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(view.settings.from ?? "");
  const [to, setTo] = useState(view.settings.to ?? "");
  const [contentSid, setContentSid] = useState(view.settings.contentSid ?? "");
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const id = (name: string) => `${view.channel}-${name}`;
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  const run = (action: () => Promise<{ error?: string | null; ok?: boolean }>, success: string) =>
    startTransition(async () => {
      const res = await action();
      // A test send that reached Twilio but failed is a result, not an action error.
      if (res.ok === false) toast.error(t("testFailed"));
      else if (res.error) toast.error(errorMessage(res.error));
      else toast.success(success);
      router.refresh();
    });

  const secrets = accountSid || authToken ? { accountSid, authToken } : undefined;

  return (
    <section
      className="space-y-4 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6"
      aria-labelledby={id("title")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id("title")} className="text-lg font-semibold">
          {t(`channelNames.${view.channel}`)}
        </h2>
        <Badge variant="outline">{t(`channelStatus.${view.status}`)}</Badge>
        {view.verified && <Badge variant="secondary">{t("verified")}</Badge>}
        {view.enabled && <Badge>{t("enabled")}</Badge>}
      </div>
      {!view.keyConfigured && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">
          {t("keyMissing")}
        </p>
      )}
      {view.lastTestAt && (
        <p className="text-sm text-muted-foreground">
          {t(view.lastTestOk ? "lastTestOk" : "lastTestFailed", {
            time: time.format(new Date(view.lastTestAt)),
            error: view.lastTestError ?? "",
          })}
        </p>
      )}
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(
            () =>
              saveNotificationChannel(view.channel, {
                provider: "twilio",
                settings: {
                  from,
                  to,
                  ...(view.channel === "WHATSAPP" && contentSid ? { contentSid } : {}),
                },
                ...(secrets ? { secrets } : {}),
              }),
            t("channelSaved"),
          );
          setAccountSid("");
          setAuthToken("");
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={id("from")}>{t("from")}</Label>
            <Input
              id={id("from")}
              value={from}
              inputMode="tel"
              placeholder="+15005550006"
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={id("to")}>{t("to")}</Label>
            <Input
              id={id("to")}
              value={to}
              inputMode="tel"
              placeholder="+905551112233"
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
          {view.channel === "WHATSAPP" && (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor={id("content")}>{t("contentSid")}</Label>
              <Input
                id={id("content")}
                value={contentSid}
                placeholder={t("contentSidPlaceholder")}
                onChange={(event) => setContentSid(event.target.value)}
                aria-describedby={id("content-hint")}
              />
              <p id={id("content-hint")} className="text-xs text-muted-foreground">
                {t("contentSidHint")}
              </p>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor={id("sid")}>{t("accountSid")}</Label>
            <Input
              id={id("sid")}
              value={accountSid}
              autoComplete="off"
              spellCheck={false}
              placeholder={view.secretHints.accountSid ?? t("accountSidPlaceholder")}
              onChange={(event) => setAccountSid(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={id("token")}>{t("authToken")}</Label>
            <Input
              id={id("token")}
              type="password"
              value={authToken}
              autoComplete="new-password"
              placeholder={view.secretHints.authToken ?? ""}
              onChange={(event) => setAuthToken(event.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {view.status === "UNCONFIGURED" ? t("secretsRequiredHint") : t("secretsKeepHint")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !from || !to}>
            {t("saveChannel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending || view.status === "UNCONFIGURED"}
            onClick={() => run(() => testNotificationChannel(view.channel), t("testSent"))}
          >
            {t("test")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending || (!view.enabled && !view.verified)}
            onClick={() =>
              run(
                () => setNotificationChannelEnabled(view.channel, !view.enabled),
                view.enabled ? t("disabledDone") : t("enabledDone"),
              )
            }
          >
            {view.enabled ? t("disable") : t("enable")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={pending || view.status === "UNCONFIGURED"}
            onClick={() => run(() => clearNotificationChannel(view.channel), t("cleared"))}
          >
            {t("clear")}
          </Button>
        </div>
      </form>
    </section>
  );
}
