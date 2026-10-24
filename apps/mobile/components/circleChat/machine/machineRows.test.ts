/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { CHAT_SIZE } from "@/components/chat/model/chatSize";
import {
  AGREED,
  CALL_RECALL,
  FOLLOW_UP,
  fixtureMessage,
  OVERLAP_POINTER,
  PLAIN_NOTE,
  PROACTIVE,
  RICH_NOTE,
  SHARED_CONVERSATION,
  TRIAGE,
  WAITING,
  WHO_KNOWS,
} from "./machineFixtures";
import {
  annotationBodyInset,
  annotationCitations,
  citationByline,
  plainTextNote,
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

describe("plainTextNote", () => {
  it("keeps the plain line for a text-only note and for a note without content", () => {
    expect(plainTextNote(PLAIN_NOTE)).toBe(true);
    expect(plainTextNote(null)).toBe(true);
  });

  it("renders the document when it holds formatting, mentions or blocks", () => {
    expect(plainTextNote(RICH_NOTE)).toBe(false);
    expect(
      plainTextNote({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "mention", attrs: { id: "member-ada", text: "Ada" } }],
          },
        ],
      }),
    ).toBe(false);
  });
});

describe("annotationBodyInset", () => {
  it("leaves room for the feedback buttons beside the note", () => {
    expect(annotationBodyInset({ proactive: TRIAGE, hooked: false })).toBe(
      CHAT_SIZE.proactiveInset + 80,
    );
    expect(annotationBodyInset({ proactive: TRIAGE, hooked: true })).toBe(
      CHAT_SIZE.proactiveInset + 100,
    );
  });

  it("narrows the room once the note is marked useful and frees it once dismissed", () => {
    expect(
      annotationBodyInset({ proactive: { ...TRIAGE, feedback: "helpful" }, hooked: false }),
    ).toBe(CHAT_SIZE.proactiveInset + 54);
    expect(annotationBodyInset({ proactive: { ...TRIAGE, dismissed: true }, hooked: false })).toBe(
      CHAT_SIZE.proactiveInset,
    );
  });
});

describe("overlap pointer notes", () => {
  it("link to the shared conversation through the related citation", () => {
    expect(
      annotationCitations({
        proactive: OVERLAP_POINTER,
        anchor: null,
        conversation: null,
      }).map(({ key }) => key),
    ).toStrictEqual(["conversation:post-shared"]);
    expect(relatedElsewhere(SHARED_CONVERSATION, "launch")).toBe(true);
  });
});

describe("notes for the newer cases", () => {
  it("name their conversation first when they stand alone", () => {
    const notes = [TRIAGE, WHO_KNOWS, CALL_RECALL, FOLLOW_UP].map((proactive) =>
      annotationCitations({ proactive, anchor: null, conversation: WAITING }).map(({ key }) => key),
    );

    expect(notes).toStrictEqual([
      ["conversation:post-waiting", "message:message-alert"],
      ["conversation:post-waiting"],
      ["conversation:post-waiting"],
      ["conversation:post-waiting"],
    ]);
  });
});
