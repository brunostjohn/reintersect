import type { CircleChatNudgeRow } from "@reintersect/zero";
import type { AgreedNudge, ProactiveMessage } from "$lib/components/circleChat/types";
import type { DecisionRunSource } from "./machineRows";
import { deterministicUlid } from "@reintersect/database/ulid";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textDocument,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import { message } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { ADA, cited, LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import {
  annotationCitations,
  citationByline,
  focusesExactly,
  loopStripSince,
  nudgeStack,
  plainTextNote,
  proactiveAnchor,
  proactiveCitations,
  proactiveDisplay,
  relatedElsewhere,
  runCardNeeded,
  triageRunBrief,
  writingDecisions,
} from "./machineRows";

const PROACTIVE: ProactiveMessage = {
  id: "proactive-1",
  case: "reopens",
  citationMessageIds: ["message-b", "message-a", "message-b"],
  decision: { id: "decision-1", kind: "decision", title: "Annual toggle", href: null },
  related: null,
  dismissed: false,
  feedback: null,
};

const nudge = (postId: string): AgreedNudge => ({
  postId,
  title: postId,
  statement: null,
  why: cited({ author: ADA, snippet: "ship it", minutes: 3 }),
  anchorMessageId: `anchor-${postId}`,
  agreedAt: 0,
});

const RUN = {
  runId: "run-1",
  conversationId: null,
  title: "Draft the timeline",
  state: "running" as const,
  startedBy: ADA,
  startedAt: 0,
  finishedAt: null,
  latestStep: null,
  pullRequest: null,
  href: "/agents/run-1",
};

describe("loopStripSince", () => {
  it("reads the time out of the read watermark", () => {
    const at = Date.UTC(2026, 9, 10, 9, 30);

    expect(loopStripSince(deterministicUlid(at, "entry"))).toEqual(Option.some(at));
  });

  it("has nothing to catch up on without a watermark or with a foreign id", () => {
    expect(loopStripSince(null)).toEqual(Option.none());
    expect(loopStripSince("e0000012345.launch")).toEqual(Option.none());
  });
});

describe("focusesExactly", () => {
  it("matches the same conversations in any order", () => {
    expect(focusesExactly(["b", "a"], ["a", "b"])).toBe(true);
    expect(focusesExactly(["a"], ["a", "b"])).toBe(false);
    expect(focusesExactly([], [])).toBe(false);
  });
});

describe("nudgeStack", () => {
  const nudges = [nudge("pricing"), nudge("checklist"), nudge("sso")];

  it("shows the newest nudge first and counts the rest", () => {
    const stack = nudgeStack({ nudges, selected: null });

    expect(stack.current?.postId).toBe("pricing");
    expect(stack.others.map(({ postId }) => postId)).toEqual(["checklist", "sso"]);
  });

  it("brings a picked nudge to the front and falls back when it leaves", () => {
    expect(nudgeStack({ nudges, selected: "sso" }).current?.postId).toBe("sso");
    expect(nudgeStack({ nudges, selected: "gone" }).current?.postId).toBe("pricing");
    expect(nudgeStack({ nudges: [], selected: null })).toEqual({ current: null, others: [] });
  });
});

describe("writingDecisions", () => {
  it("accepts the agreed nudge query rows", () => {
    expectTypeOf<CircleChatNudgeRow>().toMatchTypeOf<DecisionRunSource>();
  });

  it("marks the conversations whose Decision is still being written", () => {
    const rows: ReadonlyArray<DecisionRunSource> = [
      { id: "composing", post: { latestDecisionRun: { status: "composing" } } },
      { id: "queued", post: { latestDecisionRun: { status: "queued" } } },
      { id: "failed", post: { latestDecisionRun: { status: "failed" } } },
      { id: "never", post: { latestDecisionRun: null } },
      { id: "unloaded" },
    ];

    expect([...writingDecisions(rows)]).toEqual(["composing", "queued"]);
  });
});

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
    ).toEqual([
      "decision:decision-1",
      "conversation:post-design",
      "message:message-b",
      "message:message-a",
    ]);
  });
});

describe("proactiveAnchor", () => {
  const trigger = message({
    id: "kai-annual",
    author: ADA,
    minutes: 3,
    conversation: LABELS.agreed,
    text: ["what if we bring the annual toggle back?"],
  });
  const note = {
    ...message({
      id: "note",
      author: ADA,
      minutes: 2,
      conversation: LABELS.agreed,
      text: ["This reopens an earlier decision."],
    }),
    proactive: PROACTIVE,
  };

  it("hangs a note off the message right above it in the same conversation", () => {
    expect(proactiveAnchor({ row: note, previous: trigger })).toBe("kai-annual");
  });

  it("stands alone after another conversation, another note or nothing", () => {
    expect(
      proactiveAnchor({ row: note, previous: { ...trigger, conversation: LABELS.waiting } }),
    ).toBeNull();
    expect(proactiveAnchor({ row: note, previous: note })).toBeNull();
    expect(proactiveAnchor({ row: note, previous: undefined })).toBeNull();
  });
});

describe("annotationCitations", () => {
  const keys = (options: Parameters<typeof annotationCitations>[0]) =>
    annotationCitations(options).map(({ key }) => key);

  it("drops the message the note hangs from", () => {
    expect(
      keys({ proactive: PROACTIVE, anchor: "message-b", conversation: LABELS.agreed }),
    ).toEqual(["decision:decision-1", "message:message-a"]);
  });

  it("names the conversation first when the note stands alone", () => {
    expect(keys({ proactive: PROACTIVE, anchor: null, conversation: LABELS.agreed })).toEqual([
      `conversation:${LABELS.agreed.conversationId}`,
      "decision:decision-1",
      "message:message-b",
      "message:message-a",
    ]);
  });

  it("names the conversation once when the note already cites it", () => {
    const related = {
      postId: LABELS.agreed.conversationId,
      title: LABELS.agreed.title,
      circleName: null,
      circleEmoji: null,
      href: null,
    };

    expect(
      keys({ proactive: { ...PROACTIVE, related }, anchor: null, conversation: LABELS.agreed }),
    ).toEqual([
      "decision:decision-1",
      `conversation:${LABELS.agreed.conversationId}`,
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

describe("runCardNeeded", () => {
  const row = message({ id: "agent-run", author: ADA, minutes: 2, text: ["On it."] });

  it("draws the run card when the message carries a run", () => {
    expect(runCardNeeded({ ...row, run: RUN })).toBe(true);
    expect(runCardNeeded(row)).toBe(false);
  });

  it("leaves it to the content when the message already embeds that run", () => {
    const sourceContent = {
      type: "doc",
      content: [{ type: "agentBlock", attrs: { kind: "run", id: "run-1" } }],
    };

    expect(runCardNeeded({ ...row, run: RUN, sourceContent })).toBe(false);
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
  it("keeps the compact machine line for a text-only note and a note without content", () => {
    expect(plainTextNote(textDocument(["This might reopen an earlier decision."]))).toBe(true);
    expect(plainTextNote(null)).toBe(true);
  });

  it("renders the document once the note holds formatting, a mention or a block", () => {
    expect(
      plainTextNote(documentNode([paragraphNode([textNode("Friday", [{ type: "bold" }])])])),
    ).toBe(false);
    expect(
      plainTextNote(documentNode([paragraphNode([personMentionNode("member-ada", "Ada")])])),
    ).toBe(false);
    expect(
      plainTextNote(
        documentNode([
          textParagraphNode("Ada covered this."),
          { type: "referenceBlock", attrs: { provider: "reintersect" } },
        ]),
      ),
    ).toBe(false);
  });
});

describe("triageRunBrief", () => {
  it("briefs the run with the note's words and a link back to the conversation", () => {
    expect(
      triageRunBrief({
        text: "Checkout errors started after the 14:02 deploy.\n\ncheckout-api: 412 errors",
        title: "Checkout 500s",
        href: "https://app.reintersect.com/circles/launch/conversation/post-checkout",
      }),
    ).toStrictEqual(
      documentNode([
        textParagraphNode("Checkout errors started after the 14:02 deploy."),
        textParagraphNode("checkout-api: 412 errors"),
        paragraphNode([
          textNode("Checkout 500s", [
            {
              type: "link",
              attrs: {
                href: "https://app.reintersect.com/circles/launch/conversation/post-checkout",
              },
            },
          ]),
        ]),
      ]),
    );
  });
});
