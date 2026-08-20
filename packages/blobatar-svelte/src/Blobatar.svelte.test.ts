import { render } from "@testing-library/svelte";
import { _parts } from "blobatar";
import { happy } from "blobatar/expression";
import { describe, expect, test } from "vitest";
import Blobatar from "./Blobatar.svelte";

const svgOf = (container: HTMLElement) => container.querySelector("svg");
const imageOf = (container: HTMLElement) => container.querySelector("img");

describe("Blobatar", () => {
  test("resolves the patched _parts entry point", () => {
    expect(typeof _parts).toBe("function");
  });

  test("renders a data URI image by default", () => {
    const { container } = render(Blobatar, { name: "ada" });

    expect(imageOf(container)?.getAttribute("src")).toMatch(/^data:image\/svg\+xml,/);
    expect(svgOf(container)).toBeNull();
  });

  test("draws the same blobatar for the same name", () => {
    const first = render(Blobatar, { name: "ada" });
    const second = render(Blobatar, { name: "ada" });

    expect(imageOf(first.container)?.getAttribute("src")).toBe(
      imageOf(second.container)?.getAttribute("src"),
    );
  });

  test("draws a different blobatar for a different name", () => {
    const first = render(Blobatar, { name: "ada" });
    const second = render(Blobatar, { name: "grace" });

    expect(imageOf(first.container)?.getAttribute("src")).not.toBe(
      imageOf(second.container)?.getAttribute("src"),
    );
  });

  test("switches to inline svg when animated", () => {
    const { container } = render(Blobatar, { name: "ada", animate: "hover" });

    expect(imageOf(container)).toBeNull();
    expect(svgOf(container)?.querySelector("g")?.getAttribute("class")).toBe("mo-root");
  });

  test("marks continuous motion on the root", () => {
    const { container } = render(Blobatar, { name: "ada", animate: "always" });

    expect(svgOf(container)?.querySelector("g")?.getAttribute("class")).toBe("mo-root mo-always");
  });

  test("carries seeded motion timings as custom properties", () => {
    const { container } = render(Blobatar, { name: "ada", animate: "hover" });
    const style = svgOf(container)?.style;

    expect(style?.getPropertyValue("--mo-phase")).not.toBe("");
    expect(style?.getPropertyValue("--mo-blink")).not.toBe("");
  });

  test("keeps a caller stylesheet alongside the motion timings", () => {
    const { container } = render(Blobatar, {
      name: "ada",
      animate: "hover",
      style: "border-radius:50%",
    });
    const style = svgOf(container)?.style;

    expect(style?.getPropertyValue("--mo-phase")).not.toBe("");
    expect(style?.borderRadius).toBe("50%");
  });

  test("labels an animated blobatar that has a title", () => {
    const { container } = render(Blobatar, { name: "ada", animate: "hover", title: "Ada" });

    expect(svgOf(container)?.getAttribute("role")).toBe("img");
    expect(svgOf(container)?.getAttribute("aria-hidden")).toBeNull();
    expect(svgOf(container)?.querySelector("title")?.textContent).toBe("Ada");
  });

  test("hides an untitled animated blobatar from assistive technology", () => {
    const { container } = render(Blobatar, { name: "ada", animate: "hover" });

    expect(svgOf(container)?.getAttribute("aria-hidden")).toBe("true");
    expect(svgOf(container)?.getAttribute("role")).toBeNull();
    expect(svgOf(container)?.querySelector("title")).toBeNull();
  });

  test("falls back from alt to title", () => {
    const { container } = render(Blobatar, { name: "ada", title: "Ada" });

    expect(imageOf(container)?.getAttribute("alt")).toBe("Ada");
  });

  test("treats an untitled image as decorative", () => {
    const { container } = render(Blobatar, { name: "ada" });

    expect(imageOf(container)?.getAttribute("alt")).toBe("");
  });

  test("emits explicit dimensions on both rendering modes", () => {
    const still = render(Blobatar, { name: "ada", size: 48 });
    const moving = render(Blobatar, { name: "ada", size: 48, animate: "hover" });

    expect(imageOf(still.container)?.getAttribute("width")).toBe("48");
    expect(imageOf(still.container)?.getAttribute("height")).toBe("48");
    expect(svgOf(moving.container)?.getAttribute("width")).toBe("48");
    expect(svgOf(moving.container)?.getAttribute("height")).toBe("48");
  });

  test("preserves the animated subtree across an expression change", async () => {
    const { container, rerender } = render(Blobatar, { name: "ada", animate: "hover" });
    const root = svgOf(container)?.querySelector("g");
    const drawn = root?.firstElementChild;

    await rerender({ name: "ada", animate: "hover", expression: happy });

    expect(svgOf(container)?.querySelector("g")).toBe(root);
    expect(root?.firstElementChild).toBe(drawn);
    expect(root?.getAttribute("class")).toBe("mo-root mo-expr");
  });
});
