import { Option } from "effect";
import { describe, expect, test } from "vitest";
import { resolveTrialPhaseEvent } from "@/jobs/trialPhase";

const NOW = new Date("2026-06-01T00:00:00.000Z").getTime();
const FUTURE = "2026-06-10T00:00:00.000Z";
const PAST = "2026-05-01T00:00:00.000Z";

describe("resolveTrialPhaseEvent", () => {
  test("skips when the subscription is missing", () => {
    expect(Option.isNone(resolveTrialPhaseEvent(null, "endingSoon", NOW))).toBe(true);
    expect(Option.isNone(resolveTrialPhaseEvent(undefined, "ended", NOW))).toBe(true);
  });

  test("skips when the subscription is no longer trialing (converted/cancelled)", () => {
    const result = resolveTrialPhaseEvent(
      { status: "active", trialEnd: FUTURE },
      "endingSoon",
      NOW,
    );

    expect(Option.isNone(result)).toBe(true);
  });

  test("skips when there is no trialEnd", () => {
    expect(Option.isNone(resolveTrialPhaseEvent({ status: "trialing" }, "endingSoon", NOW))).toBe(
      true,
    );
  });

  test("emits trialEndingSoon while the trial is still active", () => {
    const result = resolveTrialPhaseEvent(
      { status: "trialing", trialEnd: FUTURE },
      "endingSoon",
      NOW,
    );

    expect(Option.isSome(result)).toBe(true);
    if (Option.isSome(result)) {
      expect(result.value).toEqual({ event: "trialEndingSoon", trialEnd: new Date(FUTURE) });
    }
  });

  test("skips endingSoon once the trial has already ended", () => {
    const result = resolveTrialPhaseEvent(
      { status: "trialing", trialEnd: PAST },
      "endingSoon",
      NOW,
    );

    expect(Option.isNone(result)).toBe(true);
  });

  test("emits trialEnded once the trial has ended", () => {
    const result = resolveTrialPhaseEvent({ status: "trialing", trialEnd: PAST }, "ended", NOW);

    expect(Option.isSome(result)).toBe(true);
    if (Option.isSome(result)) {
      expect(result.value).toEqual({
        event: "trialEnded",
        trialEnd: new Date(PAST),
      });
    }
  });

  test("skips ended while the trial is still active", () => {
    const result = resolveTrialPhaseEvent({ status: "trialing", trialEnd: FUTURE }, "ended", NOW);

    expect(Option.isNone(result)).toBe(true);
  });
});
