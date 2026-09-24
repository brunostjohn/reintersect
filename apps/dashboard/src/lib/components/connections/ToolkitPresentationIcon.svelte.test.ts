import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ToolkitPresentationIcon from "./ToolkitPresentationIcon.svelte";

const GRANOLA_VIEW_BOX = "175 175 958.2438965 1000";

const markOf = (container: HTMLElement) => container.querySelector("svg")?.getAttribute("viewBox");

afterEach(cleanup);

describe("ToolkitPresentationIcon", () => {
  it("shows the Granola mark the integrations directory shows", () => {
    const { container } = render(ToolkitPresentationIcon, { slug: "granola", name: "Granola" });

    expect(markOf(container)).toBe(GRANOLA_VIEW_BOX);
  });

  it("plates every workspace integration the same way", () => {
    for (const slug of ["granola", "github", "linear"]) {
      const { container } = render(ToolkitPresentationIcon, { slug, name: slug });

      expect(container.querySelector("span")?.className).toContain("size-6");
      expect(container.querySelector("svg")?.getAttribute("class")).toContain("size-3.5");
      cleanup();
    }
  });

  it("leaves a toolkit with no workspace integration on its remote logo", () => {
    const { container } = render(ToolkitPresentationIcon, { slug: "slack", name: "Slack" });

    expect(markOf(container)).not.toBe(GRANOLA_VIEW_BOX);
    expect(container.querySelector("img")).toBeTruthy();
  });
});
