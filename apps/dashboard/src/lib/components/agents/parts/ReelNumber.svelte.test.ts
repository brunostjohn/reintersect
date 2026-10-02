import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ReelNumber from "./ReelNumber.svelte";

const stripsOf = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>("[data-reel-place]"),
];

const transformsOf = (container: HTMLElement) =>
  stripsOf(container).map((strip) => strip.style.transform);

const settled = (container: HTMLElement) =>
  waitFor(() => expect(transformsOf(container).every((transform) => transform !== "")).toBe(true));

afterEach(cleanup);

describe("ReelNumber", () => {
  it("mounts every column at its digit with no transition to run", async () => {
    const { container } = render(ReelNumber, { props: { value: 1204 } });

    await settled(container);

    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("1204");
    expect(transformsOf(container)).toEqual([
      "translateY(calc(var(--reel-cell) * -1))",
      "translateY(calc(var(--reel-cell) * -2))",
      "translateY(calc(var(--reel-cell) * 0))",
      "translateY(calc(var(--reel-cell) * -4))",
    ]);

    for (const strip of stripsOf(container)) {
      expect(strip.style.getPropertyValue("--reel-run-dur")).toBe("0ms");
      expect(strip.style.getPropertyValue("--reel-run-delay")).toBe("0ms");
    }
  });

  it("lets the caller name what the number counts", async () => {
    const { container } = render(ReelNumber, {
      props: { value: 12, label: "12 lines added" },
    });

    await settled(container);

    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("12 lines added");
  });

  it("spins only the changed column and starts it without a stagger delay", async () => {
    const rendered = render(ReelNumber, { props: { value: 12 } });

    await settled(rendered.container);
    const before = transformsOf(rendered.container);

    await rendered.rerender({ value: 13 });
    await waitFor(() => expect(transformsOf(rendered.container)[1]).not.toBe(before[1]));

    const [tens, units] = stripsOf(rendered.container);

    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("13");
    expect(tens?.style.transform).toBe(before[0]);
    expect(tens?.style.getPropertyValue("--reel-run-dur")).toBe("0ms");
    expect(units?.style.transform).toBe("translateY(calc(var(--reel-cell) * -13))");
    expect(units?.style.getPropertyValue("--reel-run-dur")).toBe("var(--reel-dur)");
    expect(units?.style.getPropertyValue("--reel-run-delay")).toBe("calc(0 * var(--reel-stagger))");
  });

  it("hints the compositor only while a column spins", async () => {
    const rendered = render(ReelNumber, { props: { value: 12 } });

    await settled(rendered.container);

    for (const strip of stripsOf(rendered.container)) expect(strip.style.willChange).toBe("");

    await rendered.rerender({ value: 13 });
    await waitFor(() =>
      expect(stripsOf(rendered.container)[1]?.style.willChange).toBe("transform"),
    );

    const [tens, units] = stripsOf(rendered.container);

    expect(tens?.style.willChange).toBe("");

    units?.dispatchEvent(Object.assign(new Event("transitionend"), { propertyName: "transform" }));

    expect(units?.style.willChange).toBe("");
  });

  it("staggers the whole reel across a digit-count rollover", async () => {
    const rendered = render(ReelNumber, { props: { value: 999 } });

    await settled(rendered.container);
    await rendered.rerender({ value: 1000 });
    await waitFor(() => expect(stripsOf(rendered.container)).toHaveLength(4));

    const [thousands, ...spinning] = stripsOf(rendered.container);

    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("1000");
    expect(thousands?.style.transform).toBe("translateY(calc(var(--reel-cell) * -1))");
    expect(thousands?.style.getPropertyValue("--reel-run-dur")).toBe("var(--reel-arrive-dur)");
    expect(thousands?.style.opacity).toBe("1");
    expect(spinning.map((strip) => strip.style.getPropertyValue("--reel-run-delay"))).toEqual([
      "calc(1 * var(--reel-stagger))",
      "calc(2 * var(--reel-stagger))",
      "calc(3 * var(--reel-stagger))",
    ]);
  });
});
