import type { AskToJoinState } from "./askToJoin";
import { describe, expect, it } from "vitest";
import { askToJoinLabel, canAsk, isSettled } from "./askToJoin";

const STATES: readonly AskToJoinState[] = ["idle", "pending", "sent", "already", "failed"];

describe("askToJoinLabel", () => {
  it("reads what happened to the ask", () => {
    expect(STATES.map(askToJoinLabel)).toEqual([
      "Ask them to join",
      "Ask them to join",
      "Asked",
      "Already asked",
      "Couldn't ask. Try again.",
    ]);
  });
});

describe("canAsk", () => {
  it("only asks from rest or after a failure", () => {
    expect(STATES.filter(canAsk)).toEqual(["idle", "failed"]);
  });
});

describe("isSettled", () => {
  it("settles once the server took or refused the ask", () => {
    expect(STATES.filter(isSettled)).toEqual(["sent", "already"]);
  });
});
