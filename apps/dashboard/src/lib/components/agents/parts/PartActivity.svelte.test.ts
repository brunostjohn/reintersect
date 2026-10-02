import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import PartActivity from "./PartActivity.svelte";

const LONG_LABEL =
  "Searched the connector catalogue for every tool that can read a spreadsheet, a calendar and a shared drive at once.";

afterEach(cleanup);

describe("PartActivity", () => {
  it("wraps a long label instead of cutting it off", () => {
    render(PartActivity, {
      props: { activity: { icon: { type: "tools" }, label: LONG_LABEL }, shimmer: false },
    });

    const label = screen.getByText(LONG_LABEL);

    expect(label.classList.contains("truncate")).toBe(false);
    expect(label.classList.contains("break-words")).toBe(true);
    expect(label.classList.contains("line-clamp-2")).toBe(true);
  });

  it("keeps a clamped label's full text reachable through its title", () => {
    render(PartActivity, {
      props: {
        activity: { icon: { type: "terminal" }, label: "Ran pnpm test.", title: LONG_LABEL },
        shimmer: false,
      },
    });

    expect(screen.getByText("Ran pnpm test.").getAttribute("title")).toBe(LONG_LABEL);
  });
});
