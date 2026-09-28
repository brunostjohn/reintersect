import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ReintersectMark from "./ReintersectMark.svelte";
import ReintersectMarkAvatar from "./ReintersectMarkAvatar.svelte";

afterEach(cleanup);

const rootOf = (container: HTMLElement) => container.firstElementChild;

describe("ReintersectMark", () => {
  it("is always hidden from assistive technology", () => {
    const { container } = render(ReintersectMark, { class: "size-6" });
    const svg = container.querySelector("svg");

    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("class")).toBe("size-6");
  });

  it("draws every dot in the current colour", () => {
    const { container } = render(ReintersectMark);
    const paths = [...container.querySelectorAll("path")];
    const fills = paths.map((path) => path.getAttribute("fill"));

    expect(fills.length).toBe(10);
    expect(fills.every((fill) => fill === "currentColor")).toBe(true);
    expect(paths.some((path) => path.hasAttribute("fill-opacity"))).toBe(false);
  });
});

describe("ReintersectMarkAvatar", () => {
  it("is an image named by its label when a label is set", () => {
    const { container } = render(ReintersectMarkAvatar, { label: "Reintersect", class: "size-6" });
    const root = rootOf(container);

    expect(root?.getAttribute("role")).toBe("img");
    expect(root?.getAttribute("aria-label")).toBe("Reintersect");
    expect(root?.hasAttribute("aria-hidden")).toBe(false);
    expect(root?.classList.contains("size-6")).toBe(true);
  });

  it("is hidden from assistive technology without a label", () => {
    const { container } = render(ReintersectMarkAvatar);
    const root = rootOf(container);

    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.hasAttribute("role")).toBe(false);
    expect(root?.hasAttribute("aria-label")).toBe(false);
  });

  it("keeps the inner mark hidden either way", () => {
    const { container } = render(ReintersectMarkAvatar, { label: "Reintersect" });

    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
