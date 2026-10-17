import type { ExecuteRun } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import AgentRunsBlock from "./AgentRunsBlock.svelte";

const zero = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return zero.rows;
    },
  }),
}));
vi.mock("$lib/components/connect/AgentMemoryScopeNote.svelte", () => ({
  default: () => undefined,
}));
vi.mock("./AgentRunCard.svelte", async () => ({
  default: (await import("./AgentRunsBlockStubCard.svelte")).default,
}));

const run = (id: string, ongoingStreamId: string | null = null) =>
  ({
    id,
    memberId: "member-1",
    ...turnStateFixture({ id, ongoingStreamId }),
    assistantMessages: [],
  }) as unknown as ExecuteRun;

beforeEach(() => {
  vi.useFakeTimers();
  zero.rows = [];
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("AgentRunsBlock", () => {
  it("stays away until a run exists", () => {
    render(AgentRunsBlock, { postId: "post-1", teamId: "team-1" });

    expect(screen.queryByTestId("agentRunsBlock")).toBeNull();
  });

  it("leaves the count off a lone run", () => {
    zero.rows = [run("a")];
    render(AgentRunsBlock, { postId: "post-1", teamId: "team-1" });

    expect(screen.getByRole("button").textContent?.trim()).toBe("Agents");
  });

  it("counts the runs once there is more than one, open or closed", async () => {
    zero.rows = [run("a", "stream-1"), run("b")];
    render(AgentRunsBlock, { postId: "post-2", teamId: "team-1" });

    const trigger = screen.getByRole("button");
    expect(trigger.getAttribute("data-state")).toBe("open");
    expect(trigger.textContent?.trim()).toBe("Agents (2)");

    await fireEvent.click(trigger);

    expect(trigger.getAttribute("data-state")).toBe("closed");
    expect(trigger.textContent?.trim()).toBe("Agents (2)");
  });

  it("opens a short list on sight", () => {
    zero.rows = [run("a"), run("b")];
    render(AgentRunsBlock, { postId: "post-short", teamId: "team-1" });

    expect(screen.getByRole("button").getAttribute("data-state")).toBe("open");
  });

  it("folds a long list away until someone asks", () => {
    zero.rows = [run("a"), run("b"), run("c")];
    render(AgentRunsBlock, { postId: "post-long", teamId: "team-1" });

    expect(screen.getByRole("button").getAttribute("data-state")).toBe("closed");
  });

  it("keeps the rows mounted long enough for the collapse to play", async () => {
    zero.rows = [run("a", "stream-1")];
    render(AgentRunsBlock, { postId: "post-collapse", teamId: "team-1" });

    expect(screen.getAllByTestId("stubRunCard")).toHaveLength(1);

    await fireEvent.click(screen.getByRole("button"));
    expect(screen.getAllByTestId("stubRunCard")).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(300);
    expect(screen.queryByTestId("stubRunCard")).toBeNull();
  });
});
