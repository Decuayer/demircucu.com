import { getCurrentUser } from "@/lib/auth/session";
import { getPublicDisplayName } from "@/lib/users/display-name";
import { mediaUrl } from "@/lib/media/url";
import { LoginButton, MobileAuthButton, UserMenu, type SessionUser } from "./user-menu";

async function getSessionUser(): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return {
    name: getPublicDisplayName(user),
    email: user.email,
    avatarUrl: mediaUrl(user.avatarPath),
    isAdmin: user.role === "ADMIN",
  };
}

/**
 * The only request-time part of the header. Rendered inside <Suspense> so every page keeps a
 * static shell; `getCurrentUser` is deduplicated per request with the page's own checks.
 */
export async function DesktopAuth() {
  const user = await getSessionUser();
  return user ? <UserMenu user={user} /> : <LoginButton />;
}

export async function MobileAuth() {
  return <MobileAuthButton user={await getSessionUser()} />;
}
