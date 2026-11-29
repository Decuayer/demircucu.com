import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageBar } from "./language-bar";
import { ProjectCover, projectInitials } from "./project-cover";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    placeholder,
    blurDataURL: _blur,
    ...props
  }: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image in jsdom
    <img
      alt={props.alt as string}
      data-placeholder={placeholder as string}
      {...(props as object)}
    />
  ),
}));

afterEach(cleanup);

const cover = {
  path: "projects/shot.png",
  url: "https://cdn.test/projects/shot.png",
  width: 1600,
  height: 900,
  blurDataUrl: "data:image/png;base64,x",
  source: "admin" as const,
};

describe("projectInitials", () => {
  it("takes the first letters of two words, or the first two letters", () => {
    expect(projectInitials("task-manager-api")).toBe("TM");
    expect(projectInitials("NetMonitor")).toBe("NE");
    expect(projectInitials("Spotify Stream")).toBe("SS");
  });
});

describe("ProjectCover", () => {
  it("fills the frame with a screenshot and blurs it while loading", () => {
    render(
      <ProjectCover
        cover={{ ...cover, fit: "cover" }}
        title="Atlas"
        sizes="50vw"
        className="aspect-video"
      />,
    );
    const image = screen.getByRole("presentation");
    expect(image).toHaveAttribute("src", cover.url);
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveClass("object-cover");
    expect(image).toHaveAttribute("data-placeholder", "blur");
    expect(screen.getByTestId("project-cover")).toHaveClass("aspect-video");
  });

  it("shows a logo whole, without a blur", () => {
    render(<ProjectCover cover={{ ...cover, fit: "contain" }} title="Atlas" sizes="50vw" />);
    expect(screen.getByRole("presentation")).toHaveClass("object-contain");
    expect(screen.getByRole("presentation")).not.toHaveAttribute("data-placeholder");
  });

  it("falls back to the initials and the language", () => {
    render(<ProjectCover cover={null} title="task-manager-api" language="Go" sizes="50vw" />);
    expect(screen.getByTestId("project-cover")).toHaveTextContent("TMGo");
    expect(screen.queryByRole("presentation")).toBeNull();
  });
});

describe("LanguageBar", () => {
  const share = (name: string, percent: number) => ({
    name,
    percent,
    color: "#123456",
    bytes: percent,
  });

  it("draws nothing without languages", () => {
    const { container } = render(<LanguageBar shares={[]} label="Dil dağılımı" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names a single language on one line instead of a full bar", () => {
    render(<LanguageBar shares={[share("Swift", 100)]} label="Dil dağılımı" />);
    expect(screen.getByTestId("language-single")).toHaveTextContent("Dil dağılımı: Swift");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("draws the bar and a legend for several languages", () => {
    render(<LanguageBar shares={[share("TypeScript", 90), share("CSS", 10)]} label="Languages" />);
    expect(screen.getByRole("img", { name: "Languages" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "TypeScript90%",
      "CSS10%",
    ]);
  });
});
