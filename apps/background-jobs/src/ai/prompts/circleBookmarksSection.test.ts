import { describe, expect, it } from "vitest";
import { circleBookmarksSection } from "./circleBookmarksSection";

describe("circleBookmarksSection", () => {
  it("renders root links and folder links indented under their folder", () => {
    const section = circleBookmarksSection({
      circleName: "Growth",
      bookmarks: [
        { name: "Roadmap", href: "https://linear.app/reintersect/roadmap", folder: null },
        { name: "Funnel", href: "https://posthog.com/project/1/funnel", folder: "Dashboards" },
        { name: "Revenue", href: "https://stripe.com/dashboard", folder: "Dashboards" },
      ],
    });

    expect(section).toMatchInlineSnapshot(`
      "## Circle bookmarks

      Growth keeps these bookmarks, and this run started from that circle. They are links the team chose to keep close, so some will have nothing to do with this task. When one matches what you are working on, go there first, through the connected app it belongs to or the browser, instead of searching for the source. Do not repeat the list unless someone asks for it.

      - Roadmap: https://linear.app/reintersect/roadmap
      - Dashboards
        - Funnel: https://posthog.com/project/1/funnel
        - Revenue: https://stripe.com/dashboard"
    `);
    expect(section).not.toMatch(/[–—]/);
  });

  it("collapses to nothing when the circle keeps no bookmarks", () => {
    expect(circleBookmarksSection({ circleName: "Growth", bookmarks: [] })).toBe("");
  });

  it("renders names as plain text with markup neutralised", () => {
    const section = circleBookmarksSection({
      circleName: "Growth",
      bookmarks: [{ name: "<b>Docs</b>\nnow", href: "https://docs.example.com", folder: null }],
    });

    expect(section).toContain("- &lt;b&gt;Docs&lt;/b&gt; now: https://docs.example.com");
  });
});
