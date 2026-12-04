"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

/** Selection over the rows of one page (selection does not carry over to other pages). */
export function useSelection(ids: readonly string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const visible = new Set(ids);
  const current = new Set([...selected].filter((id) => visible.has(id)));
  return {
    selected: current,
    all: ids.length > 0 && current.size === ids.length,
    toggle: (id: string) =>
      setSelected((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleAll: () => setSelected(current.size === ids.length ? new Set() : new Set(ids)),
    clear: () => setSelected(new Set()),
  };
}

export interface BulkAction {
  key: string;
  label: string;
  destructive?: boolean;
  run: (ids: string[]) => Promise<{ error?: string; count?: number }>;
}

/**
 * Bulk actions over the selected rows; destructive ones ask first. Announces the result and
 * refreshes the server-rendered list.
 */
export function BulkBar({
  selected,
  actions,
  onDone,
  selectAll,
}: {
  selected: ReadonlySet<string>;
  actions: BulkAction[];
  onDone: () => void;
  selectAll: React.ReactNode;
}) {
  const t = useTranslations("adminLists");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<BulkAction | null>(null);

  const execute = (action: BulkAction) =>
    startTransition(async () => {
      const res = await action.run([...selected]);
      if (res.error) {
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success(t("bulkDone", { count: res.count ?? selected.size }));
      onDone();
      router.refresh();
    });

  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/30 p-2"
      role="group"
      aria-label={t("bulkLabel")}
    >
      {selectAll}
      <span className="px-2 text-sm text-muted-foreground" aria-live="polite">
        {t("selected", { count: selected.size })}
      </span>
      {actions.map((action) => (
        <Button
          key={action.key}
          type="button"
          size="sm"
          variant={action.destructive ? "destructive" : "outline"}
          disabled={pending || selected.size === 0}
          onClick={() => (action.destructive ? setConfirm(action) : execute(action))}
        >
          {action.label}
        </Button>
      ))}
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.label}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmBulk", { count: selected.size })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirm) execute(confirm);
                setConfirm(null);
              }}
            >
              {confirm?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
