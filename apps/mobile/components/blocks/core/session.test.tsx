/// <reference types="jest" />

import type {
  DispatchOutcome,
  IntegrationBlockActionsAdapter,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { BlockSessionOptions } from "./session";
import { renderHook } from "@testing-library/react-native";
import { useBlockSessionValue } from "./session";

const BLOCK = { id: "block_1", revision: 3, final: false };

const adapter = (overrides: Partial<IntegrationBlockActionsAdapter> = {}) => ({
  dispatch: jest.fn<
    Promise<DispatchOutcome>,
    Parameters<IntegrationBlockActionsAdapter["dispatch"]>
  >(() => Promise.resolve({ status: "completed" })),
  setViewerValue: jest.fn(),
  reopen: jest.fn(),
  searchOptions: jest.fn(() =>
    Promise.resolve({ status: "completed" as const, options: [{ value: "ada", label: "Ada" }] }),
  ),
  ...overrides,
});

const sessionWith = (overrides: Partial<BlockSessionOptions>) => {
  const options: BlockSessionOptions = {
    mode: { kind: "interactive" },
    block: BLOCK,
    viewer: { memberId: "member_1", name: "Ada", imageUrl: undefined },
    viewerValues: [{ input: "slot", value: "monday" }],
    tallies: undefined,
    actions: adapter(),
    onOpenUrl: jest.fn(),
    ...overrides,
  };

  return { options, session: renderHook(() => useBlockSessionValue(options)).result.current };
};

describe("useBlockSessionValue", () => {
  it("resolves the host mode against the block and its actions", () => {
    expect(sessionWith({}).session).toMatchObject({
      mode: { kind: "interactive" },
      writable: true,
    });
    expect(sessionWith({ mode: { kind: "static" } }).session.mode).toEqual({ kind: "static" });
    expect(sessionWith({ block: { ...BLOCK, final: true } }).session).toMatchObject({
      mode: { kind: "cannot-act", reason: "This block is closed" },
      writable: false,
    });
    expect(sessionWith({ actions: undefined }).session.mode).toEqual({
      kind: "cannot-act",
      reason: "You can't make changes here",
    });
  });

  it("reads the viewer's own values and tallies once they load", () => {
    const tallies = [
      { input: "slot", value: "monday", count: 2, voters: [] },
      { input: "other", value: "x", count: 1, voters: [] },
    ];

    expect(sessionWith({}).session.viewerValue("slot")).toBe("monday");
    expect(sessionWith({}).session.viewerValue("missing")).toBeUndefined();
    expect(sessionWith({}).session.tallies("slot")).toBeUndefined();
    expect(sessionWith({ tallies }).session.tallies("slot")).toEqual([tallies[0]]);
  });

  it("refuses to dispatch or vote when the block cannot be changed", async () => {
    const actions = adapter();
    const { session } = sessionWith({ actions, mode: { kind: "static" } });

    session.setViewerValue("slot", "friday");

    await expect(session.dispatch("a0")).resolves.toEqual({
      status: "failed",
      reason: "forbidden",
    });
    expect(actions.dispatch).not.toHaveBeenCalled();
    expect(actions.setViewerValue).not.toHaveBeenCalled();
  });

  it("dispatches with the block revision and opens an https url the app asks for", async () => {
    const actions = adapter({
      dispatch: jest.fn(() =>
        Promise.resolve<DispatchOutcome>({
          status: "completed",
          openUrl: "https://ci.example.com/runs/42",
        }),
      ),
    });
    const { session, options } = sessionWith({ actions });

    session.setViewerValue("slot", "friday");

    await expect(session.dispatch("a0", { reason: "ship" })).resolves.toMatchObject({
      status: "completed",
    });
    expect(actions.dispatch).toHaveBeenCalledWith({
      blockId: "block_1",
      revision: 3,
      ref: "a0",
      input: { reason: "ship" },
    });
    expect(actions.setViewerValue).toHaveBeenCalledWith({
      blockId: "block_1",
      input: "slot",
      value: "friday",
    });
    expect(options.onOpenUrl).toHaveBeenCalledWith("https://ci.example.com/runs/42");
  });

  it.each([
    { status: "completed", openUrl: "http://ci.example.com/runs/42" },
    { status: "completed", openUrl: "javascript:alert(1)" },
    { status: "failed", reason: "stale" },
  ] satisfies ReadonlyArray<DispatchOutcome>)("opens nothing for %o", async (outcome) => {
    const { session, options } = sessionWith({
      actions: adapter({ dispatch: jest.fn(() => Promise.resolve(outcome)) }),
    });

    await expect(session.dispatch("a0")).resolves.toEqual(outcome);
    expect(options.onOpenUrl).not.toHaveBeenCalled();
  });

  it("turns a rejected dispatch into a failure", async () => {
    const { session } = sessionWith({
      actions: adapter({ dispatch: jest.fn(() => Promise.reject(new Error("offline"))) }),
    });

    await expect(session.dispatch("a0")).resolves.toEqual({ status: "failed", reason: "failed" });
  });

  it("searches outside static mode and fails quietly otherwise", async () => {
    const actions = adapter();

    await expect(sessionWith({ actions }).session.search("s0", "ad")).resolves.toEqual({
      status: "completed",
      options: [{ value: "ada", label: "Ada" }],
    });
    expect(actions.searchOptions).toHaveBeenCalledWith({
      blockId: "block_1",
      revision: 3,
      ref: "s0",
      query: "ad",
    });
    await expect(
      sessionWith({ actions, block: { ...BLOCK, final: true } }).session.search("s0", "ad"),
    ).resolves.toMatchObject({ status: "completed" });
    await expect(
      sessionWith({ mode: { kind: "static" } }).session.search("s0", "ad"),
    ).resolves.toEqual({ status: "failed" });
    await expect(
      sessionWith({
        actions: adapter({ searchOptions: jest.fn(() => Promise.reject(new Error("down"))) }),
      }).session.search("s0", "ad"),
    ).resolves.toEqual({ status: "failed" });
  });
});
