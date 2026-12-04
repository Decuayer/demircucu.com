"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { retryNotificationDelivery } from "@/app/actions/notifications";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

export function RetryButton({ id }: { id: string }) {
  const t = useTranslations("adminNotifications");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await retryNotificationDelivery(id);
          if (res.error) toast.error(errorMessage(res.error));
          else
            toast.success(t("retried", { status: t(`deliveryStatus.${res.status ?? "PENDING"}`) }));
          router.refresh();
        })
      }
    >
      {t("retry")}
    </Button>
  );
}
