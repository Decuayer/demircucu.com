"use server";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/guards";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { invalidate } from "@/lib/cache/tags";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import { siteSettingsSchema, type SiteSettingsInput } from "@/lib/validation/content";
import { mediaPathsInHtml } from "@/lib/media/url";
import { syncMediaUsage } from "@/lib/media/usage";

/** Admin only. Unknown keys are rejected (`.strict()`), so no other column can be written. */
export async function updateSiteSettings(input: SiteSettingsInput): Promise<ActionResult> {
  try {
    const actor = await requirePermission("settings.manage");
    const { skills, hobbies, ...fields } = siteSettingsSchema.parse(input);
    const cvPaths = [fields.cvPathTr, fields.cvPathEn].filter((path): path is string => !!path);
    if (cvPaths.length > 0) {
      const pdfs = await prisma.mediaFile.count({
        where: { path: { in: cvPaths }, type: "application/pdf" },
      });
      if (pdfs !== new Set(cvPaths).size) return fail("unsupportedType");
    }
    const data = {
      ...fields,
      ...(skills ? { skills: skills as Prisma.InputJsonValue } : {}),
      ...(hobbies ? { hobbies: hobbies as Prisma.InputJsonValue } : {}),
    };
    await withAudit(actorOf(actor), async (tx, audit) => {
      const before = await tx.siteSettings.findUnique({ where: { id: "main" } });
      audit({
        action: "settings.site_updated",
        targetType: "site_settings",
        targetId: "main",
        changes: fieldChanges(before, data, Object.keys(data)),
      });
      const saved = await tx.siteSettings.upsert({
        where: { id: "main" },
        update: data,
        create: { id: "main", ...data },
        select: { aboutBioTr: true, aboutBioEn: true },
      });
      await syncMediaUsage(tx, "SITE_SETTINGS", "main", {
        optional: {
          aboutBio: [...mediaPathsInHtml(saved.aboutBioTr), ...mediaPathsInHtml(saved.aboutBioEn)],
        },
      });
    });
    invalidate({ entity: "settings" });
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateSiteSettings");
  }
}
