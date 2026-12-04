import { describe, expect, it } from "vitest";
import type { BlogPostStatus, RevisionStatus } from "@prisma/client";
import { POST_ACTIONS, postTransition, REVISION_ACTIONS, revisionTransition } from "./status";
import { communitySlug, slugify } from "./slug";

const POST_STATUSES: BlogPostStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "CHANGES_REQUESTED",
  "PUBLISHED",
  "REJECTED",
  "ARCHIVED",
];

/** The whole allowed set; every other pair must be refused. */
const ALLOWED_POST: Record<string, BlogPostStatus> = {
  "submit DRAFT": "PENDING_REVIEW",
  "submit CHANGES_REQUESTED": "PENDING_REVIEW",
  "submit REJECTED": "PENDING_REVIEW",
  "withdraw PENDING_REVIEW": "DRAFT",
  "approve PENDING_REVIEW": "PUBLISHED",
  "requestChanges PENDING_REVIEW": "CHANGES_REQUESTED",
  "reject PENDING_REVIEW": "REJECTED",
  "archive PUBLISHED": "ARCHIVED",
  "republish ARCHIVED": "PUBLISHED",
};

describe("post state machine", () => {
  for (const action of POST_ACTIONS) {
    for (const from of POST_STATUSES) {
      const expected = ALLOWED_POST[`${action} ${from}`] ?? null;
      it(`${action} from ${from} -> ${expected ?? "refused"}`, () => {
        expect(postTransition(action, from)).toBe(expected);
      });
    }
  }
});

const REVISION_STATUSES: RevisionStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "REJECTED",
  "SUPERSEDED",
];

const ALLOWED_REVISION: Record<string, RevisionStatus> = {
  "submit DRAFT": "PENDING_REVIEW",
  "submit CHANGES_REQUESTED": "PENDING_REVIEW",
  "withdraw PENDING_REVIEW": "DRAFT",
  "approve PENDING_REVIEW": "APPROVED",
  "requestChanges PENDING_REVIEW": "CHANGES_REQUESTED",
  "reject PENDING_REVIEW": "REJECTED",
  "supersede DRAFT": "SUPERSEDED",
  "supersede PENDING_REVIEW": "SUPERSEDED",
  "supersede CHANGES_REQUESTED": "SUPERSEDED",
};

describe("revision state machine", () => {
  for (const action of REVISION_ACTIONS) {
    for (const from of REVISION_STATUSES) {
      const expected = ALLOWED_REVISION[`${action} ${from}`] ?? null;
      it(`${action} from ${from} -> ${expected ?? "refused"}`, () => {
        expect(revisionTransition(action, from)).toBe(expected);
      });
    }
  }
});

describe("community slugs", () => {
  it("transliterates Turkish and adds a random suffix", () => {
    expect(slugify("Şimdi Öğrendiğim İlk Şey: Çay!")).toBe("simdi-ogrendigim-ilk-sey-cay");
    expect(communitySlug("Merhaba Dünya", () => 0)).toBe("merhaba-dunya-aaaaaa");
    expect(communitySlug("", () => 1)).toBe("post-bbbbbb");
    expect(communitySlug("x".repeat(200))).toMatch(/^x{80}-[a-z0-9]{6}$/);
  });
});
