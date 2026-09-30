import type { CallDoIt } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { doItFor, mergeDoIts } from "./liveDoIts";

const doIt = (echoId: string, overrides: Partial<CallDoIt> = {}): CallDoIt => ({
  echoId,
  memberId: "m1",
  name: "Bruno",
  conversationId: `conversation-${echoId}`,
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: 1000,
  finishedAt: null,
  ...overrides,
});

describe("mergeDoIts", () => {
  it("adds runs it has not seen, oldest first", () => {
    const merged = mergeDoIts([doIt("b", { startedAt: 2000 })], [doIt("a", { startedAt: 1000 })]);

    expect(merged.map(({ echoId }) => echoId)).toEqual(["a", "b"]);
  });

  it("keeps the same list when nothing arrives", () => {
    const current = [doIt("a")];

    expect(mergeDoIts(current, [])).toBe(current);
  });

  it("moves a run from running to done", () => {
    const done = doIt("a", { state: "done", summary: "412k", finishedAt: 5000 });

    expect(mergeDoIts([doIt("a")], [done])).toEqual([done]);
  });

  it("never lets a late running copy undo a finished run", () => {
    const failed = doIt("a", { state: "failed", finishedAt: 5000 });

    expect(mergeDoIts([failed], [doIt("a")])).toEqual([failed]);
  });
});

describe("doItFor", () => {
  it("finds the run for an echo", () => {
    const runs = [doIt("a"), doIt("b")];

    expect(doItFor(runs, "b")).toBe(runs[1]);
    expect(doItFor(runs, "c")).toBeNull();
  });
});
