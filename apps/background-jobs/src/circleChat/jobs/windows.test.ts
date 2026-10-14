import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  CARD_STATE_KEY,
  cardStateWindowKey,
  cardWindowKey,
  isStateRestart,
  lineRetryKey,
  SETTLED_WAKE_KEY,
  stateRestartKey,
} from "./windows.ts";

describe("card lanes", () => {
  it("keys the state lane apart from the describe lane", () => {
    expect(cardStateWindowKey("post-1")).toBe("refresh-conversation-card-state:post-1");
    expect(cardStateWindowKey("post-1")).not.toBe(cardWindowKey("post-1"));
  });

  it("marks a state job by its restart key, sweep restarts included", () => {
    expect(stateRestartKey(Option.none())).toBe(CARD_STATE_KEY);
    expect(stateRestartKey(Option.some("sweep-12"))).toBe("state-sweep-12");
    expect(isStateRestart(stateRestartKey(Option.some("sweep-12")))).toBe(true);
    expect(isStateRestart(CARD_STATE_KEY)).toBe(true);
    expect(isStateRestart(null)).toBe(false);
    expect(isStateRestart("sweep-12")).toBe(false);
    expect(isStateRestart(SETTLED_WAKE_KEY)).toBe(false);
    expect(isStateRestart(lineRetryKey(4))).toBe(false);
  });
});
