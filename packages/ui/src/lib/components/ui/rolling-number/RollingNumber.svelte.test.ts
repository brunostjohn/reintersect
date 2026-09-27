import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RollingNumber from "./RollingNumber.svelte";
import { rollingDigits } from "./rollingDigits.ts";

afterEach(() => cleanup());

const stripDigits = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(".rolling-number-strip"), (strip) =>
    strip.style.getPropertyValue("--rolling-number-digit"),
  );

describe("rollingDigits", () => {
  it("places each digit by its power of ten", () => {
    expect(rollingDigits(407)).toEqual([
      { place: 2, digit: 4 },
      { place: 1, digit: 0 },
      { place: 0, digit: 7 },
    ]);
    expect(rollingDigits(-12.8)).toEqual([
      { place: 1, digit: 1 },
      { place: 0, digit: 2 },
    ]);
  });
});

describe("RollingNumber", () => {
  it("reads as the plain number and draws one column per digit", () => {
    const { container, getByText } = render(RollingNumber, { value: 42 });

    expect(getByText("42").className).toContain("sr-only");
    expect(stripDigits(container)).toEqual(["4", "2"]);
    expect(
      Array.from(container.querySelectorAll(".rolling-number-column"), (column) =>
        column.getAttribute("aria-hidden"),
      ),
    ).toEqual(["true", "true"]);
  });

  it("keeps the units column when the count gains a digit and rolls it", async () => {
    const { container, rerender } = render(RollingNumber, { value: 9 });
    const units = container.querySelector(".rolling-number-strip");

    await rerender({ value: 10 });

    const strips = container.querySelectorAll(".rolling-number-strip");
    expect(strips).toHaveLength(2);
    expect(strips[1]).toBe(units);
    expect(stripDigits(container)).toEqual(["1", "0"]);
  });

  it("rolls down on a decrement and marks a static swap when motion is off", async () => {
    const { container, rerender } = render(RollingNumber, { value: 12, animate: false });

    await rerender({ value: 11, animate: false });

    expect(stripDigits(container)).toEqual(["1", "1"]);
    expect(container.querySelector(".rolling-number")?.getAttribute("data-animate")).toBe("false");
  });
});
