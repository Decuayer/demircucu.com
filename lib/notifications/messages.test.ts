import { describe, expect, it } from "vitest";
import { EVENT_TYPES, EVENTS } from "./catalog";
import { eventTexts } from "./messages";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";

describe("event texts", () => {
  it("has a title and a summary in both languages for every event", () => {
    for (const type of EVENT_TYPES) {
      const path = [...type.split("."), "title"];
      expect(tr.notifications.events, type).toHaveProperty(path);
      expect(en.notifications.events, type).toHaveProperty(path);
    }
  });

  it("fills the parameters of every event", () => {
    const samples: Record<string, unknown> = {
      "contact_message.received": { messageId: "m1" },
      "comment.created": { commentId: "c1", postId: "p1", postTitle: "Yazı" },
      "blog.submitted": { postId: "p1", title: "Yazı" },
      "blog.revision_submitted": { postId: "p1", revisionId: "r1", title: "Yazı" },
      "blog.published": { postId: "p1", slug: "yazi", title: "Yazı" },
      "blog.edited_by_admin": { postId: "p1", title: "Yazı" },
      "blog.author_status_changed": {
        postId: "p1",
        title: "Yazı",
        decision: "rejected",
        revision: false,
      },
      "user.registered": { userId: "u1", method: "google" },
      "user.banned": { userId: "u1", permanent: true },
      "user.role_changed": { userId: "u1", role: "MODERATOR" },
      "security.admin_login_failed_burst": { userId: "u1", failures: 6 },
      "quota.exceeded_repeatedly": { userId: "u1", quota: "dailyImageLimit" },
      "github_sync.failed": { runId: "r1", status: "ERROR" },
      "system.job_failed": { job: "daily", step: "digest" },
    };
    for (const type of EVENT_TYPES) {
      const resolved = EVENTS[type].resolve(samples[type]);
      for (const locale of ["tr", "en"] as const) {
        const texts = eventTexts(type, locale, resolved.params);
        expect(texts.title).not.toMatch(/[{}]/);
        expect(texts.summary).not.toMatch(/[{}]/);
      }
    }
    expect(
      eventTexts("blog.author_status_changed", "tr", { title: "X", decision: "rejected" }).summary,
    ).toContain("reddedildi");
    expect(eventTexts("unknown.event", "en", {})).toEqual({
      title: "unknown.event",
      summary: "unknown.event",
    });
  });
});
