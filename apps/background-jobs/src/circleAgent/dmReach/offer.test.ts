import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { dmReachOffered } from "./offer.ts";

describe("dmReachOffered", () => {
  it("offers DM reach to a turn someone started by mentioning the agent", () => {
    expect(dmReachOffered({ trigger: "explicit", external: false, connected: false })).toBe(true);
  });

  it("never offers DM reach to a follow-up without a mention", () => {
    expect(dmReachOffered({ trigger: "implicit", external: false, connected: false })).toBe(false);
  });

  it("never offers DM reach to a turn nobody asked for", () => {
    expect(
      Array.map(["checkBack", "proactive", "overlap", "routine", "watch"] as const, (trigger) =>
        dmReachOffered({ trigger, external: false, connected: false }),
      ),
    ).toEqual([false, false, false, false, false]);
  });

  it("never offers DM reach in an external or connected circle", () => {
    expect(dmReachOffered({ trigger: "explicit", external: true, connected: false })).toBe(false);
    expect(dmReachOffered({ trigger: "explicit", external: false, connected: true })).toBe(false);
  });
});
