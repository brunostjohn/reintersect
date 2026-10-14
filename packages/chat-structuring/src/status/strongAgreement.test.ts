import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import {
  AGREEMENT_HOLD,
  agreementHeld,
  isStrongAgreement,
  STRONG_PROPOSAL_MIN,
} from "./strongAgreement.ts";

const AGREED_AT = Date.parse("2026-10-05T09:00:00.000Z");

const HELD = AGREED_AT + Duration.toMillis(AGREEMENT_HOLD);

describe("the strong Agreed bar for the nudge and the loop digest", () => {
  it("holds an agreement back until it has held for the hold time", () => {
    expect(isStrongAgreement({ agreedAt: AGREED_AT, score: 0.9, now: HELD - 1 })).toBe(false);
    expect(isStrongAgreement({ agreedAt: AGREED_AT, score: 0.9, now: HELD })).toBe(true);
    expect(agreementHeld({ agreedAt: AGREED_AT, now: HELD - 1 })).toBe(false);
    expect(agreementHeld({ agreedAt: AGREED_AT, now: HELD })).toBe(true);
    expect(agreementHeld({ agreedAt: undefined, now: HELD })).toBe(false);
  });

  it("holds back a proposal Jev scored below the strong bar, or never scored", () => {
    expect(
      isStrongAgreement({ agreedAt: AGREED_AT, score: STRONG_PROPOSAL_MIN - 0.01, now: HELD }),
    ).toBe(false);
    expect(isStrongAgreement({ agreedAt: AGREED_AT, score: STRONG_PROPOSAL_MIN, now: HELD })).toBe(
      true,
    );
    expect(isStrongAgreement({ agreedAt: AGREED_AT, score: null, now: HELD })).toBe(false);
    expect(isStrongAgreement({ agreedAt: null, score: 0.9, now: HELD })).toBe(false);
  });
});
