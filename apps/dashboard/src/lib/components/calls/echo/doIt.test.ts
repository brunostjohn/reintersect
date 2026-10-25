import type { CallDoIt } from "$lib/components/calls/types";
import type { DoItPhase } from "./doIt";
import { describe, expect, it } from "vitest";
import {
  canDoIt,
  doItLabel,
  doItNote,
  doItPhase,
  doItWindow,
  isDoItButton,
  RECAP_DO_IT_REACH_MS,
  recapDoItWindow,
} from "./doIt";

const RUN: CallDoIt = {
  echoId: "echo-request",
  memberId: "m1",
  name: "Bruno",
  conversationId: "conversation-1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: 1000,
  finishedAt: null,
};

describe("doItPhase", () => {
  it("is idle until someone taps, and waits for a model when none is connected", () => {
    expect(doItPhase({ doIt: null, attempt: null, blocked: false })).toBe("idle");
    expect(doItPhase({ doIt: null, attempt: null, blocked: true })).toBe("noModel");
  });

  it("follows the tap until the room hears the run", () => {
    expect(doItPhase({ doIt: null, attempt: "pending", blocked: false })).toBe("pending");
    expect(doItPhase({ doIt: null, attempt: "started", blocked: false })).toBe("pending");
    expect(doItPhase({ doIt: null, attempt: "taken", blocked: false })).toBe("taken");
    expect(doItPhase({ doIt: null, attempt: "failed", blocked: false })).toBe("startFailed");
    expect(doItPhase({ doIt: null, attempt: "noModel", blocked: false })).toBe("noModel");
  });

  it("lets the run the room heard win over the viewer's own tap", () => {
    expect(doItPhase({ doIt: RUN, attempt: "taken", blocked: true })).toBe("running");
    expect(doItPhase({ doIt: { ...RUN, state: "done" }, attempt: null, blocked: false })).toBe(
      "done",
    );
  });
});

describe("canDoIt and isDoItButton", () => {
  it("only taps from idle or after a failed start", () => {
    const tappable: readonly DoItPhase[] = ["idle", "startFailed"];
    const settled: readonly DoItPhase[] = ["pending", "noModel", "taken", "running", "done"];

    expect(tappable.every(canDoIt)).toBe(true);
    expect(settled.some(canDoIt)).toBe(false);
  });

  it("shows a status line in place of the pill once someone's agent has it", () => {
    expect(isDoItButton("noModel")).toBe(true);
    expect(isDoItButton("running")).toBe(false);
    expect(isDoItButton("taken")).toBe(false);
  });
});

describe("doItLabel", () => {
  it("names whose agent has the task", () => {
    const options = { name: "Bruno", noun: "agent" };

    expect(doItLabel("idle", options)).toBe("Do it");
    expect(doItLabel("running", options)).toBe("Bruno's agent is on it");
    expect(doItLabel("done", options)).toBe("Bruno's agent is done");
    expect(doItLabel("failed", options)).toBe("Bruno's agent couldn't finish");
    expect(doItLabel("taken", options)).toBe("Someone's agent is already on it");
    expect(doItLabel("startFailed", options)).toBe("Couldn't start. Try again.");
  });
});

describe("recapDoItWindow", () => {
  it("reaches a minute either side of the cited moment", () => {
    expect(recapDoItWindow(300_000)).toEqual({
      fromMs: 300_000 - RECAP_DO_IT_REACH_MS,
      toMs: 300_000 + RECAP_DO_IT_REACH_MS,
    });
  });

  it("never starts before the meeting did", () => {
    expect(recapDoItWindow(20_000)).toEqual({ fromMs: 0, toMs: 20_000 + RECAP_DO_IT_REACH_MS });
  });
});

describe("doItWindow", () => {
  it("covers the two minutes up to ten seconds after the request", () => {
    expect(doItWindow(300_000)).toEqual({ fromMs: 190_000, toMs: 310_000 });
  });

  it("never starts before the call", () => {
    expect(doItWindow(20_000)).toEqual({ fromMs: 0, toMs: 30_000 });
  });
});

describe("doItNote", () => {
  it("puts the task in one paragraph", () => {
    expect(doItNote("Get the Q2 numbers")).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Get the Q2 numbers" }] }],
    });
  });
});
