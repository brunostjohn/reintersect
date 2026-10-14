import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import type { CurrentState } from "#circleChat/place/hysteresis";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { applyInlineReplyPrior, currentStateOf, decideMove } from "#circleChat/place/hysteresis";
import { BASE_MS, chatMessage, minutesAfter, placement } from "#circleChat/testFixtures";

const filed = (conversation: string, confidence: number): CurrentState => ({
  label: Option.some({ conversation, confidence, provisional: false }),
  overridable: false,
  arrivedAtMs: BASE_MS,
});

const unsure = (conversation: string, confidence: number): CurrentState => ({
  ...filed(conversation, confidence),
  label: Option.some({ conversation, confidence, provisional: true }),
});

interface DecideOptions {
  readonly current: CurrentState;
  readonly to: string;
  readonly confidence: number;
  readonly afterMinutes?: number;
}

const decide = ({ current, to, confidence, afterMinutes = 1 }: DecideOptions) =>
  decideMove({
    current,
    placement: placement({ messageId: "m-1", conversation: to, confidence }),
    nowMs: BASE_MS + afterMinutes * 60_000,
  });

describe("decideMove", () => {
  it("places a message that has no label yet", () => {
    const unfiled: CurrentState = {
      label: Option.none(),
      overridable: false,
      arrivedAtMs: BASE_MS,
    };

    expect(decide({ current: unfiled, to: "post-a", confidence: 0.3 })).toBe("place");
  });

  it("moves only when the new confidence beats the old by 0.15 and reaches 0.6", () => {
    expect(decide({ current: filed("post-a", 0.5), to: "post-b", confidence: 0.64 })).toBe("hold");
    expect(decide({ current: filed("post-a", 0.5), to: "post-b", confidence: 0.65 })).toBe("place");
    expect(decide({ current: filed("post-a", 0.3), to: "post-b", confidence: 0.55 })).toBe("hold");
    expect(decide({ current: filed("post-a", 0.3), to: "post-b", confidence: 0.6 })).toBe("place");
  });

  it("confirms the same conversation when the label firms up", () => {
    expect(decide({ current: unsure("post-a", 0.6), to: "post-a", confidence: 0.9 })).toBe(
      "confirm",
    );
    expect(decide({ current: filed("post-a", 0.9), to: "post-a", confidence: 0.8 })).toBe("hold");
  });

  it("freezes a label ten minutes after the message", () => {
    expect(
      decide({ current: filed("post-a", 0.3), to: "post-b", confidence: 0.95, afterMinutes: 9 }),
    ).toBe("place");
    expect(
      decide({ current: filed("post-a", 0.3), to: "post-b", confidence: 0.95, afterMinutes: 10 }),
    ).toBe("hold");
  });

  it("lets an inline reply leave its parent's conversation only for a confident new one", () => {
    const reply: CurrentState = { ...filed("post-a", 0.95), overridable: true };

    expect(decide({ current: reply, to: "post-b", confidence: 0.99 })).toBe("hold");
    expect(decide({ current: reply, to: "new:N1", confidence: 0.8 })).toBe("hold");
    expect(decide({ current: reply, to: "new:N1", confidence: 0.9 })).toBe("place");
  });
});

describe("currentStateOf", () => {
  it("marks a reply filed with its parent as overridable", () => {
    const labels = new Map<string, MessageLabel>([
      ["parent", { conversation: "post-a", confidence: 0.9, provisional: false }],
      ["child", { conversation: "post-a", confidence: 0.95, provisional: false }],
    ]);
    const state = currentStateOf(
      { labels },
      chatMessage({ id: "child", replyToId: "parent", createdAt: minutesAfter(3) }),
    );

    expect(state).toEqual({
      label: Option.some({ conversation: "post-a", confidence: 0.95, provisional: false }),
      overridable: true,
      arrivedAtMs: BASE_MS + 3 * 60_000,
    });
  });

  it("dates an edited message from its edit, so an edit unfreezes its label", () => {
    const labels = new Map<string, MessageLabel>([
      ["m-1", { conversation: "post-a", confidence: 0.6, provisional: false }],
    ]);
    const current = currentStateOf(
      { labels },
      chatMessage({ id: "m-1", createdAt: minutesAfter(0), editedAt: minutesAfter(30) }),
    );

    expect(current.arrivedAtMs).toBe(BASE_MS + 30 * 60_000);
    expect(
      decideMove({
        current,
        placement: placement({ messageId: "m-1", conversation: "post-b", confidence: 0.95 }),
        nowMs: BASE_MS + 31 * 60_000,
      }),
    ).toBe("place");
  });
});

describe("applyInlineReplyPrior", () => {
  const labels = new Map<string, MessageLabel>([
    ["parent", { conversation: "post-a", confidence: 0.9, provisional: false }],
    ["chatter", { conversation: "smalltalk", confidence: 0.9, provisional: false }],
  ]);
  const targets = [
    chatMessage({ id: "reply", replyToId: "parent", createdAt: minutesAfter(1) }),
    chatMessage({ id: "nested", replyToId: "reply", createdAt: minutesAfter(2) }),
    chatMessage({ id: "aside", replyToId: "chatter", createdAt: minutesAfter(3) }),
  ];

  it("pulls a reply back to its parent's conversation unless it confidently starts a new one", () => {
    const prior = applyInlineReplyPrior({
      request: { targets, labels },
      placements: [
        placement({ messageId: "reply", conversation: "post-b", confidence: 0.9 }),
        placement({ messageId: "nested", conversation: "new:N1", confidence: 0.86 }),
        placement({ messageId: "aside", conversation: "post-b", confidence: 0.7 }),
      ],
    });

    expect(prior).toEqual([
      placement({
        messageId: "reply",
        conversation: "post-a",
        confidence: 0.95,
        overridable: true,
        source: "tier0:inlineReply",
      }),
      placement({ messageId: "nested", conversation: "new:N1", confidence: 0.86 }),
      placement({ messageId: "aside", conversation: "post-b", confidence: 0.7 }),
    ]);
  });

  it("follows a reply chain through messages placed in the same pass", () => {
    const prior = applyInlineReplyPrior({
      request: { targets, labels },
      placements: [
        placement({ messageId: "reply", conversation: "post-a", confidence: 0.9 }),
        placement({ messageId: "nested", conversation: "post-c", confidence: 0.7 }),
      ],
    });

    expect(prior[1]).toMatchObject({ conversation: "post-a", source: "tier0:inlineReply" });
  });
});
