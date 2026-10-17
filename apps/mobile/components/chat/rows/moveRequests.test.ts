/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatAuthor } from "@/components/chat/model/types";
import { clockTime } from "@/lib/calendarTime";
import {
  circleLabel,
  formatMoveTime,
  hiddenMoveLines,
  moveRequestState,
  requestPreviewLines,
} from "./moveRequests";

jest.mock("@reintersect/zero/mutations", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroMutationsMock(),
);

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const AT = Date.parse("2026-10-11T09:00:00.000Z");

const KAI: ChatAuthor = {
  actorId: PARTNER,
  name: "Kai Brennan",
  shortName: "Kai",
  identity: {
    kind: "member",
    id: PARTNER,
    name: "Kai Brennan",
    subtitle: null,
    avatarId: PARTNER,
    user: null,
    href: "/people/member-kai",
  },
  isViewer: false,
};

describe("moveRequestState", () => {
  it.each([
    { name: "needs the partner", partner: VIEWER, canAnswer: true, state: "needsYou" },
    { name: "can't be answered here", partner: VIEWER, canAnswer: false, state: "unanswerable" },
    { name: "waits on the other person", partner: PARTNER, canAnswer: true, state: "waiting" },
  ])("a pending request $name", ({ partner, canAnswer, state }) => {
    expect(
      moveRequestState(
        { status: "pending", partnerMemberId: partner },
        { viewerId: VIEWER, canAnswer },
      ),
    ).toBe(state);
  });

  it("reads approved and declined requests", () => {
    const viewer = { viewerId: VIEWER, canAnswer: true };

    expect(moveRequestState({ status: "approved", partnerMemberId: VIEWER }, viewer)).toBe("moved");
    expect(moveRequestState({ status: "declined", partnerMemberId: VIEWER }, viewer)).toBe(
      "declined",
    );
  });
});

describe("requestPreviewLines", () => {
  it("matches each line to the people in the DM", () => {
    const lines = requestPreviewLines(
      [
        { messageId: "dm-1", authorMemberId: PARTNER, createdAt: AT, text: "Lisbon?" },
        { messageId: "dm-2", authorMemberId: "member-gone", createdAt: AT, text: "" },
      ],
      [KAI],
    );

    expect(lines).toStrictEqual([
      { messageId: "dm-1", author: KAI, at: AT, text: "Lisbon?" },
      { messageId: "dm-2", author: null, at: AT, text: "" },
    ]);
  });

  it("drops an unreadable preview", () => {
    expect(requestPreviewLines({ broken: true }, [KAI])).toStrictEqual([]);
  });
});

describe("circleLabel", () => {
  it("puts the emoji before the name when there is one", () => {
    expect(circleLabel({ name: "Launch", emoji: "🚀" })).toBe("🚀 Launch");
    expect(circleLabel({ name: "Launch", emoji: "" })).toBe("Launch");
    expect(circleLabel({ name: "Launch" })).toBe("Launch");
  });
});

describe("formatMoveTime", () => {
  it("shows only the clock time on the same day", () => {
    expect(formatMoveTime({ at: AT, now: AT + 60_000 })).toBe(clockTime(AT));
  });

  it("adds the date on another day", () => {
    expect(formatMoveTime({ at: AT, now: AT + 3 * 86_400_000 })).not.toBe(clockTime(AT));
  });
});

describe("hiddenMoveLines", () => {
  it("counts the messages beyond the shown lines", () => {
    expect(hiddenMoveLines({ shown: 3, lines: 3, total: 7 })).toBe(4);
    expect(hiddenMoveLines({ shown: 2, lines: 2, total: 2 })).toBe(0);
  });
});
