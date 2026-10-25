import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORDMARK_GLYPHS } from "$lib/components/homepage/footer-wordmark/glyphs";
import HomeFooter from "./HomeFooter.svelte";

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));
vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));
vi.mock("./footer-wordmark", () => ({
  createFooterWordmark: vi.fn(() => ({ setSuspended: vi.fn(), destroy: vi.fn() })),
}));

afterEach(cleanup);

const mount = () => {
  const view = render(HomeFooter, { props: { suspended: false } });
  const band = view.container.querySelector<HTMLElement>(".homepage-footer-wordmark");
  if (!band) throw new Error("Expected the footer wordmark band");

  return band;
};

describe("HomeFooter", () => {
  it("ships the wordmark armed so the outline never paints before the draw", () => {
    const band = mount();
    const outline = Array.from(band.querySelectorAll(".wordmark-outline path"));

    expect(band.dataset.draw).toBe("armed");
    expect(outline).toHaveLength(WORDMARK_GLYPHS.length);
    outline.forEach((path) => {
      expect(path.getAttribute("pathLength")).toBe("1");
    });
  });

  it("links to About, Integrations and the Slack comparison", () => {
    const view = render(HomeFooter, { props: { suspended: false } });

    expect(view.getByRole("link", { name: "About" }).getAttribute("href")).toBe("/about");
    expect(view.getByRole("link", { name: "Integrations" }).getAttribute("href")).toBe(
      "/integrations",
    );
    expect(view.getByRole("link", { name: "Reintersect vs Slack" }).getAttribute("href")).toBe(
      "/compare/slack",
    );
  });

  it("leaves the revealed copy undashed", () => {
    const band = mount();
    const reveal = Array.from(band.querySelectorAll(".wordmark-reveal path"));

    expect(reveal).toHaveLength(WORDMARK_GLYPHS.length);
    reveal.forEach((path) => {
      expect(path.getAttribute("pathLength")).toBeNull();
    });
  });
});
