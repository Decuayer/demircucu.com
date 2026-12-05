import { cleanup, render, screen } from "@testing-library/react";
import { useTranslations } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { FullMessages } from "./full-messages";

function AdminTitle() {
  const t = useTranslations("adminAudit");
  return <p>{t("title")}</p>;
}

afterEach(cleanup);

describe("FullMessages", () => {
  it("provides every namespace in the page language (unknown locales fall back to Turkish)", async () => {
    render(await FullMessages({ locale: "en", children: <AdminTitle /> }));
    expect(screen.getByText("Audit log")).toBeInTheDocument();
    cleanup();
    function Nav() {
      const t = useTranslations("adminUsers");
      return <p>{t("title")}</p>;
    }
    render(await FullMessages({ locale: "xx", children: <Nav /> }));
    expect(screen.getByText("Kullanıcılar")).toBeInTheDocument();
  });
});
