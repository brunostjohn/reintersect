/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { AGREED, fixtureMessage, PROACTIVE, WAITING } from "./machineFixtures";
import {
  annotationCitations,
  citationByline,
  proactiveAnchor,
  proactiveCitations,
  proactiveDisplay,
  relatedElsewhere,
} from "./machineRows";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);

describe("proactiveDisplay", () => {
  it("stays open until someone dismisses it", () => {
    expect(proactiveDisplay(PROACTIVE)).toBe("open");
    expect(proactiveDisplay({ dismissed: true, feedback: null })).toBe("folded");
    expect(proactiveDisplay({ dismissed: true, feedback: "unhelpful" })).toBe("folded");
  });

  it("keeps a message marked useful in view until someone dismisses it", () => {
    expect(proactiveDisplay({ dismissed: false, feedback: "helpful" })).toBe("acknowledged");
    expect(proactiveDisplay({ dismissed: true, feedback: "helpful" })).toBe("folded");
  });
});

describe("proactiveCitations", () => {
  it("leads with the Decision, then the related conversation, then each message once", () => {
    expect(
      proactiveCitations({
        ...PROACTIVE,
        related: {
          postId: "post-design",
          title: "Pricing page",
          circleName: null,
          circleEmoji: null,
          href: null,
        },
      }).map(({ key }) => key),
    ).toStrictEqual([
      "decision:decision-1",
      "conversation:post-design",
      "message:message-b",
      "message:message-a",
    ]);
  });
});

describe("proactiveAnchor", () => {
  const trigger = fixtureMessage({ id: "kai-annual", conversation: AGREED });
  const note = fixtureMessage({ id: "note", conversation: AGREED, proactive: PROACTIVE });

  it("hangs a note off the message right above it in the same conversation", () => {
    expect(proactiveAnchor({ row: note, previous: trigger })).toBe("kai-annual");
  });

  it("stands alone after another conversation, another note or nothing", () => {
    expect(
      proactiveAnchor({ row: note, previous: { ...trigger, conversation: WAITING } }),
    ).toBeNull();
    expect(proactiveAnchor({ row: note, previous: note })).toBeNull();
    expect(proactiveAnchor({ row: note, previous: undefined })).toBeNull();
    expect(proactiveAnchor({ row: note, previous: null })).toBeNull();
  });
});

describe("annotationCitations", () => {
  const keys = (options: Parameters<typeof annotationCitations>[0]) =>
    annotationCitations(options).map(({ key }) => key);

  it("drops the message the note hangs from", () => {
    expect(keys({ proactive: PROACTIVE, anchor: "message-b", conversation: AGREED })).toStrictEqual(
      ["decision:decision-1", "message:message-a"],
    );
  });

  it("names the conversation first when the note stands alone", () => {
    expect(keys({ proactive: PROACTIVE, anchor: null, conversation: AGREED })).toStrictEqual([
      `conversation:${AGREED.conversationId}`,
      "decision:decision-1",
      "message:message-b",
      "message:message-a",
    ]);
  });

  it("names the conversation once when the note already cites it", () => {
    const related = {
      postId: AGREED.conversationId,
      title: AGREED.title,
      circleName: null,
      circleEmoji: null,
      href: null,
    };

    expect(
      keys({ proactive: { ...PROACTIVE, related }, anchor: null, conversation: AGREED }),
    ).toStrictEqual([
      "decision:decision-1",
      `conversation:${AGREED.conversationId}`,
      "message:message-b",
      "message:message-a",
    ]);
  });
});

describe("relatedElsewhere", () => {
  const related = {
    postId: "post-hero",
    title: "Pricing page hero",
    circleName: "Design",
    circleEmoji: null,
    href: "/circles/design/conversation/post-hero",
  };

  it("links out to a conversation in another circle", () => {
    expect(relatedElsewhere(related, "launch")).toBe(true);
  });

  it("opens a conversation in this circle in place", () => {
    expect(
      relatedElsewhere({ ...related, href: "/circles/launch/conversation/post-hero" }, "launch"),
    ).toBe(false);
    expect(relatedElsewhere({ ...related, circleName: null }, "launch")).toBe(false);
    expect(relatedElsewhere({ ...related, href: null }, "launch")).toBe(false);
  });
});

describe("citationByline", () => {
  const now = new Date(2026, 9, 9, 15, 30).getTime();
  const daysBefore = (days: number, hour = 10) => new Date(2026, 9, 9 - days, hour).getTime();

  it("says today and yesterday by the calendar day, not by elapsed hours", () => {
    expect(citationByline({ name: "Kai", at: daysBefore(0, 0), now })).toBe("Kai, today");
    expect(citationByline({ name: "Kai", at: daysBefore(1, 23), now })).toBe("Kai, yesterday");
  });

  it("names the weekday within the last week", () => {
    expect(citationByline({ name: "Kai", at: daysBefore(4), now })).toBe("Kai, Monday");
    expect(citationByline({ name: "Kai", at: daysBefore(6), now })).toBe("Kai, Saturday");
  });

  it("falls back to the date after a week, adding the year only when it differs", () => {
    expect(citationByline({ name: "Kai", at: daysBefore(7), now })).toBe("Kai, Oct 2");
    expect(citationByline({ name: "Kai", at: new Date(2025, 11, 30).getTime(), now })).toBe(
      "Kai, Dec 30, 2025",
    );
  });
});
