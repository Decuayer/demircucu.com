import { cleanup, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

afterEach(cleanup);

describe("EmptyState", () => {
  it("announces the title, the reason and the way out", () => {
    render(
      <EmptyState
        icon={Inbox}
        title="Yazı bulunamadı"
        description="Bu etiketle yayımlanmış yazı yok."
        action={<button type="button">Filtreyi kaldır</button>}
        className="mb-12"
      />,
    );
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(
      "Yazı bulunamadıBu etiketle yayımlanmış yazı yok.Filtreyi kaldır",
    );
    expect(status).toHaveClass("mb-12");
    expect(screen.getByRole("button", { name: "Filtreyi kaldır" })).toBeInTheDocument();
    expect(status.querySelector("svg")?.closest("[aria-hidden]")).not.toBeNull();
  });

  it("works with a title only", () => {
    render(<EmptyState icon={Inbox} title="Henüz içerik yok" />);
    expect(screen.getByRole("status")).toHaveTextContent("Henüz içerik yok");
    expect(screen.getByRole("status").querySelectorAll("p")).toHaveLength(1);
  });
});
