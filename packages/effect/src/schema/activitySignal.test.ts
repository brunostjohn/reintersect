import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Order, Schema } from "effect";
import { ActivityDomainActSchema } from "./activityDomainAct";
import {
  ACTIVITY_SIGNAL_KINDS,
  ActivitySignalSchema,
  dmStreamKey,
  memberSignalsOf,
} from "./activitySignal";

const decodeSignal = Schema.decodeUnknownEither(ActivitySignalSchema, {
  onExcessProperty: "error",
});

const MENTION = {
  kind: "person-mentioned-in-comment",
  organizationId: "org-1",
  context: {
    circleId: "circle-1",
    cardId: null,
    title: null,
    titleByMachine: false,
    agentKind: null,
  },
  subject: { kind: "conversation", id: "post-1" },
  occurrenceKey: "mention:comment-1",
  position: { streamKind: "conversation", streamId: "post-1", key: "01JA0000000000000000000001" },
  actorId: "bea",
  occurredAt: 1,
  watchingMemberIds: ["cy"],
  audience: [
    {
      memberId: "ada",
      reason: "mentioned",
      tier: "needsYou",
      verb: "reply",
      target: "comment-1",
      readThroughKey: null,
      repliedThroughKey: null,
      request: { identity: "mention:comment-1", mode: "conversational" },
    },
    {
      memberId: "cy",
      reason: "mentioned",
      tier: "needsYou",
      verb: "reply",
      target: "comment-1",
      readThroughKey: "01JA0000000000000000000001",
      repliedThroughKey: null,
      request: { identity: "mention:comment-1", mode: "conversational" },
    },
  ],
};

describe("ActivitySignalSchema", () => {
  it("covers every catalogue kind exactly once", () => {
    const kinds = Array.flatMap(
      ActivitySignalSchema.members,
      (member) => member.fields.kind.literals,
    );

    expect(Array.sort(kinds, Order.string)).toEqual(
      Array.sort(ACTIVITY_SIGNAL_KINDS, Order.string),
    );
  });

  it("decodes a stream request signal and projects it per member", () => {
    const signal = Either.getOrThrow(decodeSignal(MENTION));
    const [ada, cy] = memberSignalsOf(signal);

    expect(ada).toMatchObject({
      memberId: "ada",
      position: MENTION.position,
      readAt: null,
      watching: false,
      request: { identity: "mention:comment-1", mode: "conversational" },
    });
    expect(cy).toMatchObject({ watching: true, readThroughKey: MENTION.position.key });
  });

  it("rejects a request on a kind whose catalogue row has none", () => {
    const signal = { ...MENTION, kind: "new-post-activity" };

    expect(Either.isLeft(decodeSignal(signal))).toBe(true);
  });

  it("rejects an exact request mode on a conversational kind", () => {
    const signal = {
      ...MENTION,
      audience: [{ ...MENTION.audience[0], request: { identity: "x", mode: "exact" } }],
    };

    expect(Either.isLeft(decodeSignal(signal))).toBe(true);
  });

  it("rejects a stream position on a discrete kind", () => {
    const signal = {
      ...MENTION,
      kind: "poll-closed",
      audience: [
        {
          memberId: "ada",
          reason: "decided",
          tier: "worthKnowing",
          verb: null,
          target: null,
          readAt: null,
        },
      ],
    };

    expect(Either.isLeft(decodeSignal(signal))).toBe(true);

    const { position: _position, ...discrete } = signal;

    expect(Either.isRight(decodeSignal(discrete))).toBe(true);
  });

  it("rejects a subject kind outside the kind's catalogue row", () => {
    const signal = { ...MENTION, subject: { kind: "agentChat", id: "chat-1" } };

    expect(Either.isLeft(decodeSignal(signal))).toBe(true);
  });
});

describe("ActivityDomainActSchema", () => {
  it("decodes each port act", () => {
    const subject = { kind: "conversation", id: "post-1" };
    const acts = [
      { _tag: "replied", memberId: "ada", subject, position: null, at: 1 },
      { _tag: "readThrough", memberId: "ada", subject, position: null, at: 1 },
      { _tag: "requestResolved", memberId: "ada", subject, requestIdentity: "x", at: 1 },
      { _tag: "requestCancelled", memberId: "ada", subject, requestIdentity: "x", at: 1 },
      { _tag: "subjectRemoved", memberId: "ada", subject, at: 1 },
      { _tag: "accessLost", memberId: "ada", subject, at: 1 },
    ];

    expect(
      Array.every(acts, (act) =>
        Either.isRight(Schema.decodeUnknownEither(ActivityDomainActSchema)(act)),
      ),
    ).toBe(true);
  });
});

describe("dmStreamKey", () => {
  it("orders by createdAt, then by message id, as plain strings", () => {
    const keys = [
      dmStreamKey(1_000_000_000_000, "b"),
      dmStreamKey(999_999_999_999, "z"),
      dmStreamKey(1_000_000_000_000, "a"),
      dmStreamKey(1_000_000_000_001, "a"),
    ];

    expect(Array.sort(keys, Order.string)).toEqual([
      dmStreamKey(999_999_999_999, "z"),
      dmStreamKey(1_000_000_000_000, "a"),
      dmStreamKey(1_000_000_000_000, "b"),
      dmStreamKey(1_000_000_000_001, "a"),
    ]);
  });
});
