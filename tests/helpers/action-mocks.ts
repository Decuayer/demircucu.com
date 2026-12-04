/**
 * Shared mocks for integration tests that call server actions directly (outside Next.js).
 * Import this module first; the actions are then loaded with dynamic `await import()` so the
 * mocks registered here are in place (vi.mock is not hoisted out of helper modules).
 */
import { vi } from "vitest";
import type { Profile } from "@prisma/client";

export const auth: { current: Profile | null } = { current: null };
export const cache = { updateTag: vi.fn(), revalidateTag: vi.fn() };
export const headerValues = { ip: "203.0.113.7" };
/** Callbacks passed to `after()`; not run (the follow-up expiry is unit-tested in lib/cache). */
export const afterTasks: (() => unknown)[] = [];

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: vi.fn(async () => auth.current),
  // A profile with emailVerifiedAt stands for a confirmed Supabase account.
  getAuthUser: vi.fn(async () =>
    auth.current
      ? {
          id: auth.current.id,
          email_confirmed_at: auth.current.emailVerifiedAt?.toISOString() ?? null,
        }
      : null,
  ),
}));

vi.mock("next/cache", () => ({
  updateTag: cache.updateTag,
  revalidateTag: cache.revalidateTag,
  revalidatePath: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  after: vi.fn((task: () => unknown) => afterTasks.push(task)),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-forwarded-for": headerValues.ip })),
  cookies: vi.fn(async () => ({ getAll: () => [], set: vi.fn() })),
}));

/** Supabase admin API used by account services (`app_metadata` updates); calls are recorded. */
export const supabaseAdmin = {
  updates: [] as { id: string; attributes: Record<string, unknown> }[],
  deleted: [] as string[],
  failNext: false,
  auth: {
    admin: {
      deleteUser: vi.fn(async (id: string) => {
        if (supabaseAdmin.failNext) {
          supabaseAdmin.failNext = false;
          return { data: { user: null }, error: { code: "unexpected_failure", status: 500 } };
        }
        supabaseAdmin.deleted.push(id);
        return { data: { user: null }, error: null };
      }),
      updateUserById: vi.fn(async (id: string, attributes: Record<string, unknown>) => {
        if (supabaseAdmin.failNext) {
          supabaseAdmin.failNext = false;
          return { data: { user: null }, error: { code: "unexpected_failure", status: 500 } };
        }
        supabaseAdmin.updates.push({ id, attributes });
        return { data: { user: { id } }, error: null };
      }),
    },
  },
};

/** In-memory bucket: path -> bytes. Uploads, downloads and deletes act on it. */
export const storageObjects = new Map<string, Uint8Array>();

vi.mock("@/lib/supabase/storage", () => ({
  BUCKET_NAME: "media",
  deleteFileFromStorage: vi.fn(async (path: string) => {
    storageObjects.delete(path);
    return { success: true };
  }),
  uploadFileToStorage: vi.fn(),
  getSupabaseAdmin: () => supabaseAdmin,
  putObject: vi.fn(async (path: string, bytes: Uint8Array) => {
    storageObjects.set(path, bytes);
  }),
  downloadObject: vi.fn(async (path: string, maxBytes: number) => {
    const bytes = storageObjects.get(path);
    if (!bytes) return { ok: false, reason: "missing" };
    if (bytes.byteLength > maxBytes) return { ok: false, reason: "tooLarge" };
    return { ok: true, bytes };
  }),
  createIncomingUpload: vi.fn(async (ownerId?: string) => {
    const path = `incoming/${ownerId ? `${ownerId}.` : ""}${crypto.randomUUID()}`;
    return { ok: true, path, signedUrl: `https://storage.test/upload/${path}` };
  }),
}));

vi.mock("@/i18n/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
