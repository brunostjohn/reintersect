import { describe, expect, it } from "vitest";
import {
  CIRCLE_PANE_MEMORY_LIMIT,
  CIRCLE_PANE_MEMORY_PREFIX,
  circlePaneMemoryKey,
  type RememberedCirclePanes,
  rememberedPaneFor,
  rememberedPaneKey,
  withoutRememberedPane,
  withRememberedPane,
} from "$lib/preferences/circlePaneMemory";

const POST = { kind: "conversation", postId: "post-1" } as const;
const ABOUT = { kind: "about" } as const;

describe("circlePaneMemoryKey", () => {
  it("scopes the memory to the member's user and workspace", () => {
    expect(circlePaneMemoryKey({ userId: "user_kai", orgId: "org_acme" })).toBe(
      `${CIRCLE_PANE_MEMORY_PREFIX}::user_kai::org_acme`,
    );
  });
});

describe("withRememberedPane", () => {
  it("keeps one pane per circle and moves a changed circle to the most recent end", () => {
    const first = withRememberedPane({ panes: [], teamId: "team_a", pane: POST });
    const second = withRememberedPane({ panes: first, teamId: "team_b", pane: ABOUT });
    const third = withRememberedPane({ panes: second, teamId: "team_a", pane: ABOUT });

    expect(third).toEqual([
      { teamId: "team_b", pane: ABOUT },
      { teamId: "team_a", pane: ABOUT },
    ]);
    expect(rememberedPaneFor(third, "team_a")).toEqual(ABOUT);
    expect(rememberedPaneFor(third, "team_c")).toBeUndefined();
  });

  it("remembers only the most recent circles", () => {
    const panes = Array.from(
      { length: CIRCLE_PANE_MEMORY_LIMIT + 5 },
      (_, index) => index,
    ).reduce<RememberedCirclePanes>(
      (stored, index) => withRememberedPane({ panes: stored, teamId: `team_${index}`, pane: POST }),
      [],
    );

    expect(panes).toHaveLength(CIRCLE_PANE_MEMORY_LIMIT);
    expect(rememberedPaneFor(panes, "team_0")).toBeUndefined();
    expect(rememberedPaneFor(panes, `team_${CIRCLE_PANE_MEMORY_LIMIT + 4}`)).toEqual(POST);
  });
});

describe("withoutRememberedPane", () => {
  it("forgets one circle and leaves the others", () => {
    const panes = withRememberedPane({
      panes: withRememberedPane({ panes: [], teamId: "team_a", pane: POST }),
      teamId: "team_b",
      pane: ABOUT,
    });

    expect(withoutRememberedPane(panes, "team_a")).toEqual([{ teamId: "team_b", pane: ABOUT }]);
  });
});

describe("rememberedPaneKey", () => {
  it("tells conversations and About apart", () => {
    expect(rememberedPaneKey(POST)).toBe("conversation:post-1");
    expect(rememberedPaneKey({ kind: "conversation", postId: "post-2" })).toBe(
      "conversation:post-2",
    );
    expect(rememberedPaneKey(ABOUT)).toBe("about");
  });
});
