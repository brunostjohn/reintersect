import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import SidebarContent from "./sidebar-content.svelte";

afterEach(cleanup);

describe("SidebarContent", () => {
  it("suppresses chaining and edge affordances on the navigation scroller", () => {
    const { container } = render(SidebarContent, { class: "navigation-content" });
    const scroller = container.querySelector('[data-sidebar="content"]');

    expect(scroller?.classList.contains("overflow-auto")).toBe(true);
    expect(scroller?.classList.contains("overscroll-none")).toBe(true);
    expect(scroller?.classList.contains("group-data-[collapsible=icon]:overflow-hidden")).toBe(
      true,
    );
    expect(scroller?.classList.contains("navigation-content")).toBe(true);
  });
});
