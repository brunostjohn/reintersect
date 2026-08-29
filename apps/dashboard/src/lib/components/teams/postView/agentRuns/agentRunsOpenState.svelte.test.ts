import { describe, expect, it } from "vitest";
import { openAgentRunsFor, useAgentRunsOpenState } from "./agentRunsOpenState.svelte";

describe("useAgentRunsOpenState", () => {
  it("follows the automatic state until the reader toggles it", () => {
    let autoOpen = $state(true);
    const state = useAgentRunsOpenState(() => ({ postId: "post-auto", autoOpen }));

    expect(state.open).toBe(true);

    autoOpen = false;
    expect(state.open).toBe(false);

    state.toggle(true);
    expect(state.open).toBe(true);

    autoOpen = true;
    state.toggle(false);
    expect(state.open).toBe(false);
  });

  it("remembers the toggle per post for the page session", () => {
    const first = useAgentRunsOpenState(() => ({ postId: "post-first", autoOpen: false }));
    const second = useAgentRunsOpenState(() => ({ postId: "post-second", autoOpen: false }));

    first.toggle(true);

    expect(first.open).toBe(true);
    expect(second.open).toBe(false);
    expect(useAgentRunsOpenState(() => ({ postId: "post-first", autoOpen: false })).open).toBe(
      true,
    );
  });
});

describe("openAgentRunsFor", () => {
  it("reopens a box the reader collapsed by hand", () => {
    const state = useAgentRunsOpenState(() => ({ postId: "post-collapsed", autoOpen: false }));

    state.toggle(false);
    expect(state.open).toBe(false);

    openAgentRunsFor("post-collapsed");
    expect(state.open).toBe(true);
  });

  it("leaves other posts alone", () => {
    const other = useAgentRunsOpenState(() => ({ postId: "post-untouched", autoOpen: false }));

    openAgentRunsFor("post-elsewhere");

    expect(other.open).toBe(false);
  });
});
