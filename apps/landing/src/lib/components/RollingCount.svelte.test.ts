import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RollingCount from "./RollingCount.svelte";

afterEach(cleanup);

const columnsOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(".rolling-digit"));

describe("RollingCount", () => {
  it("renders one column per digit with the place and digit on the element", () => {
    const view = render(RollingCount, { props: { value: 509 } });
    const columns = columnsOf(view.container);

    expect(view.container.querySelector(".sr-only")?.textContent).toBe("509");
    expect(columns.map((column) => column.style.getPropertyValue("--digit"))).toEqual([
      "5",
      "0",
      "9",
    ]);
    expect(columns.map((column) => column.style.getPropertyValue("--place"))).toEqual([
      "2",
      "1",
      "0",
    ]);
    expect(view.container.querySelector(".rolling-digits")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("keeps existing columns by place when the value changes and grows", async () => {
    const view = render(RollingCount, { props: { value: 509 } });
    const before = columnsOf(view.container);

    await view.rerender({ value: 1407 });
    const after = columnsOf(view.container);

    expect(after).toHaveLength(4);
    expect(after.slice(1)).toEqual(before);
    expect(after.map((column) => column.style.getPropertyValue("--digit"))).toEqual([
      "1",
      "4",
      "0",
      "7",
    ]);
    expect(view.container.querySelector(".sr-only")?.textContent).toBe("1407");
  });
});
