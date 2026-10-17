/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { DmAgreedSource } from "./dmAgreed";
import { dmAgreed } from "./dmAgreed";

const AT = Date.parse("2026-10-09T12:00:00.000Z");

const state = (overrides: Partial<DmAgreedSource>): DmAgreedSource => ({
  agreedAt: AT,
  agreedClearedAt: null,
  agreedStatement: "Move the offsite to the 24th.",
  agreedMessageId: "dm-1",
  ...overrides,
});

describe("dmAgreed", () => {
  it("has nothing to show before the pair has any state", () => {
    expect(dmAgreed(undefined)).toBeNull();
    expect(dmAgreed(null)).toBeNull();
  });

  it("has nothing to show when nothing was agreed", () => {
    expect(dmAgreed(state({ agreedAt: null }))).toBeNull();
  });

  it("shows an agreement with its statement and evidence message", () => {
    expect(dmAgreed(state({}))).toStrictEqual({
      agreedAt: AT,
      statement: "Move the offsite to the 24th.",
      messageId: "dm-1",
    });
  });

  it("stays away once it was dismissed", () => {
    expect(dmAgreed(state({ agreedClearedAt: AT + 1 }))).toBeNull();
    expect(dmAgreed(state({ agreedClearedAt: AT }))).toBeNull();
  });

  it("comes back for a newer agreement after an old dismissal", () => {
    expect(dmAgreed(state({ agreedAt: AT + 10, agreedClearedAt: AT }))).toMatchObject({
      agreedAt: AT + 10,
    });
  });

  it("keeps an agreement that has no statement or evidence yet", () => {
    expect(dmAgreed(state({ agreedStatement: null, agreedMessageId: null }))).toStrictEqual({
      agreedAt: AT,
      statement: null,
      messageId: null,
    });
  });
});
