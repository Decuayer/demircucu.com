"use client";

import type { PreferenceMatrix } from "@/lib/notifications/preferences";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { updateNotificationPreference } from "@/app/actions/notifications";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

type Channel = PreferenceMatrix["channels"][number]["channel"];
type Settings = PreferenceMatrix["channels"][number]["settings"];

const toTime = (minutes: number | null) =>
  minutes === null
    ? ""
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const toMinutes = (value: string) => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

function useSave() {
  const t = useTranslations("adminNotifications");
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  const save = (input: Parameters<typeof updateNotificationPreference>[0], undo?: () => void) =>
    startTransition(async () => {
      const res = await updateNotificationPreference(input);
      if (res.error) {
        undo?.();
        toast.error(errorMessage(res.error));
      } else toast.success(t("preferenceSaved"));
    });
  return { pending, save };
}

/**
 * The event x channel matrix with section switches (G6). Each change is saved at once; choices
 * equal to the default are not stored, so new events start with their defaults.
 */
export function PreferenceMatrixForm({ matrix }: { matrix: PreferenceMatrix }) {
  const t = useTranslations("adminNotifications");
  const [state, setState] = useState(matrix);
  const { pending, save } = useSave();
  const channels = state.channels.map((item) => item.channel);

  const setCell = (type: string, channel: Channel, enabled: boolean) =>
    setState((current) => ({
      ...current,
      sections: current.sections.map((section) => ({
        ...section,
        events: section.events.map((event) =>
          event.type !== type
            ? event
            : {
                ...event,
                cells: event.cells.map((cell) =>
                  cell.channel === channel ? { ...cell, enabled, isDefault: false } : cell,
                ),
              },
        ),
      })),
    }));
  const setSection = (name: string, enabled: boolean) =>
    setState((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.section === name ? { ...section, enabled } : section,
      ),
    }));

  return (
    <div className="space-y-6">
      {state.sections
        .filter((section) => section.events.length > 0)
        .map((section) => (
          <section
            key={section.section}
            className="space-y-3 rounded-xl border border-border/50 bg-card/50 p-4"
            aria-labelledby={`section-${section.section}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={`section-${section.section}`} className="font-semibold">
                {t(`sectionNames.${section.section}`)}
              </h2>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={section.enabled}
                  disabled={pending}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setSection(section.section, enabled);
                    save({ kind: "section", section: section.section, enabled }, () =>
                      setSection(section.section, !enabled),
                    );
                  }}
                  className="accent-primary"
                />
                {t("sectionOn")}
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-describedby={`section-${section.section}`}>
                <caption className="sr-only">{t(`sectionNames.${section.section}`)}</caption>
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th scope="col" className="p-2 font-medium">
                      {t("event")}
                    </th>
                    {channels.map((channel) => (
                      <th key={channel} scope="col" className="p-2 text-center font-medium">
                        {t(`channelNames.${channel}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {section.events.map((event) => (
                    <tr key={event.type} className={section.enabled ? undefined : "opacity-60"}>
                      <th scope="row" className="p-2 text-left font-normal">
                        {t(`eventNames.${event.type}`)}
                      </th>
                      {event.cells.map((cell) => (
                        <td key={cell.channel} className="p-2 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${t(`eventNames.${event.type}`)}: ${t(`channelNames.${cell.channel}`)}`}
                            checked={cell.enabled}
                            disabled={pending || !section.enabled}
                            onChange={(change) => {
                              const enabled = change.target.checked;
                              setCell(event.type, cell.channel, enabled);
                              save(
                                {
                                  kind: "event",
                                  eventType: event.type,
                                  channel: cell.channel,
                                  enabled,
                                },
                                () => setCell(event.type, cell.channel, !enabled),
                              );
                            }}
                            className="h-4 w-4 accent-primary"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      <section className="space-y-4" aria-labelledby="channel-settings">
        <h2 id="channel-settings" className="text-lg font-semibold">
          {t("channelSettings")}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {state.channels.map((item) => (
            <ChannelSettingsForm
              key={item.channel}
              channel={item.channel}
              initial={item.settings}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

const TIME_ZONES = ["Europe/Istanbul", "Europe/Berlin", "Europe/London", "UTC", "America/New_York"];

function ChannelSettingsForm({ channel, initial }: { channel: Channel; initial: Settings }) {
  const t = useTranslations("adminNotifications");
  const [values, setValues] = useState(initial);
  const [start, setStart] = useState(toTime(initial.quietStartMin));
  const [end, setEnd] = useState(toTime(initial.quietEndMin));
  const { pending, save } = useSave();
  const quiet = channel === "SMS" || channel === "WHATSAPP";
  const id = (name: string) => `${channel}-${name}`;
  return (
    <form
      className="space-y-3 rounded-xl border border-border/50 bg-card/50 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        save({
          kind: "channel",
          channel,
          enabled: values.enabled,
          ...(channel === "EMAIL" ? { emailMode: values.emailMode } : {}),
          ...(quiet
            ? {
                quietStartMin: toMinutes(start),
                quietEndMin: toMinutes(end),
                timeZone: values.timeZone,
              }
            : {}),
        });
      }}
    >
      <h3 className="font-medium">{t(`channelNames.${channel}`)}</h3>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.enabled}
          onChange={(event) => setValues({ ...values, enabled: event.target.checked })}
          className="accent-primary"
        />
        {t("channelOn")}
      </label>
      {channel === "EMAIL" && (
        <fieldset className="space-y-1">
          <legend className="text-sm">{t("emailMode")}</legend>
          {(["INSTANT", "DAILY_DIGEST"] as const).map((mode) => (
            <label key={mode} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={id("mode")}
                checked={values.emailMode === mode}
                onChange={() => setValues({ ...values, emailMode: mode })}
                className="accent-primary"
              />
              {t(`emailModes.${mode}`)}
            </label>
          ))}
        </fieldset>
      )}
      {quiet && (
        <fieldset className="space-y-2">
          <legend className="text-sm">{t("quietHours")}</legend>
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1">
              <Label htmlFor={id("start")}>{t("quietStart")}</Label>
              <input
                id={id("start")}
                type="time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
                className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={id("end")}>{t("quietEnd")}</Label>
              <input
                id={id("end")}
                type="time"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={id("zone")}>{t("timeZone")}</Label>
              <select
                id={id("zone")}
                value={values.timeZone}
                onChange={(event) => setValues({ ...values, timeZone: event.target.value })}
                className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                {[...new Set([values.timeZone, ...TIME_ZONES])].map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("quietHint")}</p>
        </fieldset>
      )}
      <Button type="submit" size="sm" disabled={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
