import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { adminListUsers } from "@/lib/data/admin";
import { userListSchema } from "@/lib/admin/users";
import { isBanned } from "@/lib/auth/account";
import { formatDate } from "@/lib/format-date";
import { getPublicDisplayName } from "@/lib/users/display-name";
import { Badge } from "@/components/ui/badge";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import {
  FilterSelect,
  Pagination,
  param,
  SearchForm,
  type Query,
} from "@/components/admin/list-controls";

const PATH = "/admin/users";

/** Users (G4): server-side search, filters, sort and pages; every parameter is in the URL. */
export default async function AdminUsersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/users">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminUsers" });
  const parsed = userListSchema.safeParse({
    q: param(query, "q"),
    role: param(query, "role"),
    status: param(query, "status"),
    provider: param(query, "provider"),
    from: param(query, "from"),
    to: param(query, "to"),
    sort: param(query, "sort"),
    dir: param(query, "dir"),
    page: param(query, "page"),
  });
  const filters = parsed.success ? parsed.data : userListSchema.parse({});
  const { rows, total, page, pageSize } = await adminListUsers(filters);
  const q: Query = query;

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} icon={Users} />
      <SearchForm label={t("searchLabel")} q={filters.q}>
        <FilterSelect
          name="role"
          label={t("role")}
          value={filters.role}
          options={[
            { value: "", label: t("all") },
            ...(["USER", "MODERATOR", "ADMIN"] as const).map((role) => ({
              value: role,
              label: t(`roles.${role}`),
            })),
          ]}
        />
        <FilterSelect
          name="status"
          label={t("status")}
          value={filters.status}
          options={[
            { value: "", label: t("all") },
            ...(["active", "banned", "unverified", "onboardingIncomplete"] as const).map(
              (status) => ({ value: status, label: t(`statuses.${status}`) }),
            ),
          ]}
        />
        <FilterSelect
          name="provider"
          label={t("provider")}
          value={filters.provider}
          options={[
            { value: "", label: t("all") },
            ...(["email", "google", "linkedin_oidc", "apple"] as const).map((provider) => ({
              value: provider,
              label: t(`providers.${provider}`),
            })),
          ]}
        />
        <div className="space-y-1">
          <label htmlFor="filter-from" className="text-sm font-medium">
            {t("from")}
          </label>
          <input
            id="filter-from"
            name="from"
            type="date"
            defaultValue={param(query, "from")}
            className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-to" className="text-sm font-medium">
            {t("to")}
          </label>
          <input
            id="filter-to"
            name="to"
            type="date"
            defaultValue={param(query, "to")}
            className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
          />
        </div>
        <FilterSelect
          name="sort"
          label={t("sort")}
          value={filters.sort}
          options={(["createdAt", "lastSignInAt", "name", "username"] as const).map((sort) => ({
            value: sort,
            label: t(`sorts.${sort}`),
          }))}
        />
        <FilterSelect
          name="dir"
          label={t("direction")}
          value={filters.dir}
          options={[
            { value: "desc", label: t("desc") },
            { value: "asc", label: t("asc") },
          ]}
        />
      </SearchForm>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div
          role="region"
          aria-label={t("title")}
          tabIndex={0}
          className="overflow-x-auto rounded-lg border border-border/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <table className="w-full text-sm" data-testid="users-table">
            <caption className="sr-only">{t("title")}</caption>
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  {t("user")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("role")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("status")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("provider")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("joined")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("lastSignIn")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((user) => {
                const banned = isBanned(user);
                const onboarded = user.onboardingCompletedAt && user.usernameConfirmedAt;
                return (
                  <tr key={user.id}>
                    <td className="p-3">
                      <Link
                        href={`${PATH}/${user.id}`}
                        className="font-medium text-link hover:underline"
                      >
                        {getPublicDisplayName({ ...user, displayNamePreference: "FULL_NAME" }) ??
                          user.email}
                      </Link>
                      <p className="text-xs break-all text-muted-foreground">{user.email}</p>
                    </td>
                    <td className="p-3">{t(`roles.${user.role}`)}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {banned && <Badge variant="destructive">{t("statuses.banned")}</Badge>}
                        {!user.emailVerifiedAt && (
                          <Badge variant="outline">{t("statuses.unverified")}</Badge>
                        )}
                        {!onboarded && (
                          <Badge variant="outline">{t("statuses.onboardingIncomplete")}</Badge>
                        )}
                        {!banned && user.emailVerifiedAt && onboarded && (
                          <Badge variant="secondary">{t("statuses.active")}</Badge>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      {user.authProviders
                        .map((provider) =>
                          t.has(`providers.${provider}`) ? t(`providers.${provider}`) : provider,
                        )
                        .join(", ")}
                    </td>
                    <td className="p-3 whitespace-nowrap">{formatDate(user.createdAt, locale)}</td>
                    <td className="p-3 whitespace-nowrap">
                      {user.lastSignInAt ? formatDate(user.lastSignInAt, locale) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pathname={PATH} query={q} page={page} pageSize={pageSize} total={total} />
    </div>
  );
}
