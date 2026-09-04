import { describe, expect, it } from "vitest";
import {
  RECONNECT_MAX_DELAY_MS,
  RECONNECT_SETTLE_DELAY_MS,
  reconnectDelayMs,
} from "./reconnectBackoff";

describe("reconnectDelayMs", () => {
  it("attaches immediately to a stream this client has never held", () => {
    expect(reconnectDelayMs({ attempts: 3, hasAttachedToStream: false, random: () => 1 })).toBe(0);
  });

  it("floors every re-arm at the settle delay", () => {
    expect(reconnectDelayMs({ attempts: 0, hasAttachedToStream: true, random: () => 0 })).toBe(
      RECONNECT_SETTLE_DELAY_MS,
    );
    expect(reconnectDelayMs({ attempts: 5, hasAttachedToStream: true, random: () => 0 })).toBe(
      RECONNECT_SETTLE_DELAY_MS,
    );
  });

  it("grows the jitter ceiling exponentially with attempts", () => {
    expect(reconnectDelayMs({ attempts: 0, hasAttachedToStream: true, random: () => 1 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + 1000,
    );
    expect(reconnectDelayMs({ attempts: 2, hasAttachedToStream: true, random: () => 1 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + 4000,
    );
  });

  it("caps the ceiling at the max delay", () => {
    expect(reconnectDelayMs({ attempts: 10, hasAttachedToStream: true, random: () => 1 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + RECONNECT_MAX_DELAY_MS,
    );
  });

  it("spreads the delay across the ceiling", () => {
    expect(reconnectDelayMs({ attempts: 3, hasAttachedToStream: true, random: () => 0.5 })).toBe(
      RECONNECT_SETTLE_DELAY_MS + 4000,
    );
  });
});
