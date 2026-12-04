"use client";

import { Popover } from "@base-ui/react/popover";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export const TOUR_STEPS = ["title", "toolbar", "content", "status", "submit"] as const;
type Step = (typeof TOUR_STEPS)[number];

function target(step: Step): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${step}"]`);
}

/**
 * First-use tour of the editor (G3): one popover after another next to the element it explains
 * (Base UI Popover, no tour library). Keyboard: the popup takes focus, Tab reaches its buttons,
 * Escape skips. Finishing or skipping calls `onFinish` (stored on the profile); the help button
 * opens it again.
 */
export function EditorTour({ open, onFinish }: { open: boolean; onFinish: () => void }) {
  const t = useTranslations("writer.tour");
  const [index, setIndex] = useState(0);
  const step = TOUR_STEPS[index] ?? "title";

  useEffect(() => {
    if (!open) return;
    target(step)?.scrollIntoView({ block: "center", behavior: "auto" });
  }, [open, step]);

  const finish = () => {
    setIndex(0);
    onFinish();
  };
  const last = index === TOUR_STEPS.length - 1;

  return (
    <Popover.Root
      open={open}
      modal={false}
      onOpenChange={(next) => {
        if (!next) finish();
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={() => target(step)}
          side="bottom"
          align="start"
          sideOffset={8}
          className="z-50"
        >
          <Popover.Popup
            aria-label={t("label")}
            data-testid="editor-tour"
            className="w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-lg outline-none"
          >
            <p className="text-xs text-muted-foreground">
              {t("step", { current: index + 1, total: TOUR_STEPS.length })}
            </p>
            <Popover.Title className="font-semibold">{t(`steps.${step}.title`)}</Popover.Title>
            <Popover.Description className="text-sm text-muted-foreground">
              {t(`steps.${step}.body`)}
            </Popover.Description>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={finish}>
                {t("skip")}
              </Button>
              <div className="flex gap-2">
                {index > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIndex(index - 1)}
                  >
                    {t("back")}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => (last ? finish() : setIndex(index + 1))}
                >
                  {last ? t("done") : t("next")}
                </Button>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
