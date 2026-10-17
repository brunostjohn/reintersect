/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { presenceRowsOf } from "./presenceRows";

jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);

const LEGACY = {
  legacyPresenceOverride: "idle" as const,
  legacyPresenceOverrideUntil: 1,
  legacyCustomStatusEmoji: "🥱",
  legacyCustomStatusText: "Old",
  legacyCustomStatusUntil: 2,
  legacyInCallSince: 3,
};

describe("presenceRowsOf", () => {
  it("keeps the override, the custom status and the call stamp from the presence row", () => {
    const [row] = presenceRowsOf([
      {
        id: "member-ada",
        dndCallsRing: false,
        ...LEGACY,
        presence: {
          id: "member-ada",
          presenceOverride: "dnd",
          presenceOverrideUntil: 100,
          customStatusEmoji: "🌴",
          customStatusText: "On holiday",
          customStatusUntil: 200,
          inCallSince: 300,
          updatedAt: 0,
        },
      },
    ]);

    expect(row).toEqual({
      id: "member-ada",
      dndCallsRing: false,
      presenceOverride: "dnd",
      presenceOverrideUntil: 100,
      customStatusEmoji: "🌴",
      customStatusText: "On holiday",
      customStatusUntil: 200,
      inCallSince: 300,
    });
  });

  it("reads the legacy columns until the member has a presence row", () => {
    const [row] = presenceRowsOf([
      { id: "member-kai", dndCallsRing: true, ...LEGACY, presence: undefined },
    ]);

    expect(row).toEqual({
      id: "member-kai",
      dndCallsRing: true,
      presenceOverride: "idle",
      presenceOverrideUntil: 1,
      customStatusEmoji: "🥱",
      customStatusText: "Old",
      customStatusUntil: 2,
      inCallSince: 3,
    });
  });
});
