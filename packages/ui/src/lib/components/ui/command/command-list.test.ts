import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CommandListTest from "./command-list.test.svelte";

afterEach(cleanup);

describe("CommandList", () => {
  it("contains scroll chaining on the results scroller while preserving edge affordances", () => {
    const { container } = render(CommandListTest);
    const scroller = container.querySelector('[role="listbox"]');

    expect(scroller?.classList.contains("overflow-y-auto")).toBe(true);
    expect(scroller?.classList.contains("overscroll-contain")).toBe(true);
    expect(scroller?.classList.contains("overscroll-none")).toBe(false);
    expect(scroller?.classList.contains("max-h-[300px]")).toBe(true);
    expect(scroller?.classList.contains("command-list-test")).toBe(true);
  });
});
