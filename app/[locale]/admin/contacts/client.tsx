"use client";

import type { ContactMessage } from "@prisma/client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { BulkBar, useSelection } from "@/components/admin/bulk";
import { bulkManageMessages } from "@/app/actions/admin-users";
import { setContactMessageRead } from "@/app/actions/admin";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { formatDate } from "@/lib/format-date";

type Action = "markRead" | "markUnread" | "archive" | "unarchive" | "delete";

/**
 * Contact messages of the current page: open one to read it (marks it read), select several
 * for bulk actions (G5). `#message-<id>` (dashboard links) opens that message.
 */
export default function AdminContactsClient({ messages }: { messages: ContactMessage[] }) {
  const t = useTranslations("adminModeration");
  const locale = useLocale();
  const errorMessage = useActionErrorMessage();
  const selection = useSelection(messages.map((message) => message.id));
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);

  const open = (message: ContactMessage) => {
    const opening = openId !== message.id;
    setOpenId(opening ? message.id : null);
    if (opening && !message.read && !readIds.has(message.id)) {
      setReadIds((previous) => new Set(previous).add(message.id));
      void setContactMessageRead({ id: message.id, read: true }).then((res) => {
        if (res.error) toast.error(errorMessage(res.error));
      });
    }
  };

  useEffect(() => {
    const match = /^#message-(.+)$/.exec(window.location.hash);
    if (!match) return;
    // A deep link opens its message once after mount, like a click.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpenId(match[1] ?? null);
    document.getElementById(`message-${match[1]}`)?.scrollIntoView?.({ block: "center" });
  }, []);

  const run = (action: Action) => async (ids: string[]) => bulkManageMessages(action, { ids });

  return (
    <div className="space-y-3">
      <BulkBar
        selected={selection.selected}
        onDone={selection.clear}
        selectAll={
          <label className="flex items-center gap-2 px-2 text-sm">
            <input
              type="checkbox"
              checked={selection.all}
              onChange={selection.toggleAll}
              className="accent-primary"
            />
            {t("selectAll")}
          </label>
        }
        actions={[
          { key: "markRead", label: t("markRead"), run: run("markRead") },
          { key: "markUnread", label: t("markUnread"), run: run("markUnread") },
          { key: "archive", label: t("archive"), run: run("archive") },
          { key: "unarchive", label: t("unarchive"), run: run("unarchive") },
          { key: "delete", label: t("delete"), destructive: true, run: run("delete") },
        ]}
      />
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noMessages")}</p>
      ) : (
        <ul
          className="divide-y divide-border/60 rounded-lg border border-border/60"
          data-testid="message-list"
        >
          {messages.map((message) => {
            const unread = !message.read && !readIds.has(message.id);
            const expanded = openId === message.id;
            return (
              <li key={message.id} id={`message-${message.id}`} className="flex gap-3 p-4">
                <input
                  type="checkbox"
                  aria-label={t("select", { name: message.name })}
                  checked={selection.selected.has(message.id)}
                  onChange={() => selection.toggle(message.id)}
                  className="mt-1 accent-primary"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`message-body-${message.id}`}
                    onClick={() => open(message)}
                    className="flex w-full flex-wrap items-center gap-2 text-left text-sm"
                  >
                    <span className={unread ? "font-semibold" : "font-medium"}>{message.name}</span>
                    <span className="text-muted-foreground">
                      {message.subject || t("noSubject")}
                    </span>
                    {unread && <Badge>{t("unread")}</Badge>}
                    {message.archivedAt && <Badge variant="outline">{t("archived")}</Badge>}
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatDate(message.createdAt, locale)}
                    </span>
                  </button>
                  {expanded && (
                    <div id={`message-body-${message.id}`} className="space-y-2 pt-2 text-sm">
                      <a href={`mailto:${message.email}`} className="text-link hover:underline">
                        {message.email}
                      </a>
                      <p className="break-words whitespace-pre-wrap">{message.message}</p>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
