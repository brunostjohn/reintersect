/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { RECONNECT_MAX_DELAY_MS, reconnectDelay } from "./zeroReconnectDelay";

describe("reconnectDelay", () => {
  it("retries quickly at first, whatever the jitter", () => {
    expect([0, 1, 2].map((attempt) => reconnectDelay(attempt, 0.9))).toStrictEqual([
      250, 500, 1000,
    ]);
  });

  it("then backs off exponentially with full jitter", () => {
    expect(reconnectDelay(3, 1)).toBe(2000);
    expect(reconnectDelay(4, 1)).toBe(4000);
    expect(reconnectDelay(4, 0.5)).toBe(2000);
  });

  it("never waits longer than the cap", () => {
    expect(reconnectDelay(40, 1)).toBe(RECONNECT_MAX_DELAY_MS);
  });
});
