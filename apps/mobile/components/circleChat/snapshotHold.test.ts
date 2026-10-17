/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { OPEN_TIMEOUT_MS } from "@/hooks/chat/chatPages";
import { holdDecision } from "./snapshotHold";

const SHOWN = { scope: "team-1", value: "page-1", since: null };

describe("holdDecision", () => {
  it("shows the next snapshot once every lookup it needs has resolved", () => {
    expect(
      holdDecision({ scope: "team-1", shown: SHOWN, next: "page-2", resolved: true, now: 10 }),
    ).toEqual({ scope: "team-1", value: "page-2", since: null });
  });

  it("keeps the shown snapshot and stamps when the hold began", () => {
    const held = holdDecision({
      scope: "team-1",
      shown: SHOWN,
      next: "page-2",
      resolved: false,
      now: 10,
    });

    expect(held).toEqual({ scope: "team-1", value: "page-1", since: 10 });
    expect(
      holdDecision({ scope: "team-1", shown: held, next: "page-3", resolved: false, now: 500 }),
    ).toEqual({ scope: "team-1", value: "page-1", since: 10 });
  });

  it("lets the next snapshot through once a hold outlives the open timeout", () => {
    const held = { ...SHOWN, since: 10 };

    expect(
      holdDecision({
        scope: "team-1",
        shown: held,
        next: "page-3",
        resolved: false,
        now: 10 + OPEN_TIMEOUT_MS,
      }),
    ).toEqual({ scope: "team-1", value: "page-3", since: null });
  });

  it("has nothing to show before the first snapshot resolves", () => {
    expect(
      holdDecision({ scope: "team-1", shown: null, next: "page-1", resolved: false, now: 0 }),
    ).toBeNull();
  });
});
