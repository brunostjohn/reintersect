import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ViewerReactionsHost from "./ViewerReactionsHost.test.svelte";

const REACTIONS = [{ emoji: "👍", count: 2, names: ["Mara Quinn", "Aaron Boodman"] }];

describe.each([true, false])("ViewerReactions with interactive=%s", (interactive) => {
  it("matches compact dashboard chat chips when requested", () => {
    const { body } = render(ViewerReactionsHost, {
      props: { reactions: REACTIONS, compact: true, interactive },
    });

    expect(body).toContain("min-h-6");
    expect(body).toContain("px-2 py-[3px]");
    expect(body).not.toContain("min-h-7");
    expect(body.includes("viewer-reaction-touch-target")).toBe(interactive);
    expect(body).toContain('aria-label="👍, 2 reactions"');
  });

  it("preserves the default size outside chat", () => {
    const { body } = render(ViewerReactionsHost, { props: { reactions: REACTIONS, interactive } });

    expect(body).toContain("min-h-7");
    expect(body).toContain("px-2.5 py-1.5");
    expect(body).not.toContain("viewer-reaction-touch-target");
  });
});
