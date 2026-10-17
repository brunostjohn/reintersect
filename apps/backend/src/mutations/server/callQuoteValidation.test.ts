import type { CallQuoteMatchOptions } from "#mutations/server/callQuoteValidation";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { makeCallQuoteNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit, Order } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { callQuoteMatches, verifyCallQuote } from "#mutations/server/callQuoteValidation";
import { commentServerMutators } from "#mutations/server/comment";
import { validateDmQuotes } from "#mutations/server/dmQuoteValidation";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { DM_CALL_LINE, seedCall, seedDmCallLine } from "#routes/calls/callTestFixtures";

const ORIGIN_MS = 1_790_000_000_000;

const guest = (guestName: string) => ({ kind: "guest" as const, guestName, member: null });

const GRACE = guest("Grace Hopper");
const ADA = guest("Ada Lovelace");

const segment = (seq: number, participantId: string, text: string) => ({
  seq,
  participantId,
  startMs: seq * 2000,
  endMs: seq * 2000 + 1500,
  text,
  participant: participantId === "grace" ? GRACE : ADA,
});

const SEGMENTS = [
  segment(4, "grace", "So we agree,"),
  segment(5, "grace", "no launch before the audit."),
  segment(6, "ada", "Agreed. I'll book the auditor."),
];

const SOURCE = {
  kind: "call",
  id: "call-1",
  postId: "post-1",
  fromSeq: 4,
  toSeq: 6,
  startMs: 8000,
  spokenAt: ORIGIN_MS + 8000,
} as const;

const GRACE_TURN = { name: "Grace Hopper", text: "So we agree, no launch before the audit." };
const ADA_TURN = { name: "Ada Lovelace", text: "Agreed. I'll book the auditor." };

const MATCHING: CallQuoteMatchOptions = {
  source: SOURCE,
  turns: [GRACE_TURN, ADA_TURN],
  call: { postId: "post-1", timelineOriginMs: BigInt(ORIGIN_MS) },
  segments: SEGMENTS,
};

describe("callQuoteMatches", () => {
  it("accepts turns that match the transcript's speakers and words", () => {
    expect(callQuoteMatches(MATCHING)).toBe(true);
  });

  it("accepts trimmed words, case and spacing changes, and a spoken time within 1 s", () => {
    expect(
      callQuoteMatches({
        ...MATCHING,
        source: { ...SOURCE, spokenAt: ORIGIN_MS + 8900 },
        turns: [
          { name: "Grace Hopper", text: "NO launch   before the audit." },
          { name: "Ada Lovelace", text: "agreed." },
        ],
      }),
    ).toBe(true);
  });

  it("refuses altered words, a renamed speaker or a different number of turns", () => {
    expect(
      callQuoteMatches({
        ...MATCHING,
        turns: [{ ...GRACE_TURN, text: "So we agree, launch now." }, ADA_TURN],
      }),
    ).toBe(false);
    expect(
      callQuoteMatches({ ...MATCHING, turns: [GRACE_TURN, { ...ADA_TURN, name: "Ada" }] }),
    ).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, turns: [GRACE_TURN] })).toBe(false);
  });

  it("accepts a single turn trimmed to whole words at both ends", () => {
    expect(
      callQuoteMatches({
        ...MATCHING,
        source: { ...SOURCE, fromSeq: 6, startMs: 12_000, spokenAt: ORIGIN_MS + 12_000 },
        turns: [{ name: "Ada Lovelace", text: "I'll book" }],
        segments: SEGMENTS.slice(2),
      }),
    ).toBe(true);
  });

  it("refuses a quote that starts or ends inside a word", () => {
    const adaOnly = (text: string) =>
      callQuoteMatches({
        ...MATCHING,
        source: { ...SOURCE, fromSeq: 6, startMs: 12_000, spokenAt: ORIGIN_MS + 12_000 },
        turns: [{ name: "Ada Lovelace", text }],
        segments: SEGMENTS.slice(2),
      });

    expect(adaOnly("ll book the auditor.")).toBe(false);
    expect(adaOnly("book the audit")).toBe(false);
    expect(adaOnly("greed.")).toBe(false);
  });

  it("refuses a first turn that stops early, a last turn that starts late or a trimmed middle", () => {
    expect(
      callQuoteMatches({
        ...MATCHING,
        turns: [{ ...GRACE_TURN, text: "So we agree, no launch" }, ADA_TURN],
      }),
    ).toBe(false);
    expect(
      callQuoteMatches({
        ...MATCHING,
        turns: [GRACE_TURN, { ...ADA_TURN, text: "I'll book the auditor." }],
      }),
    ).toBe(false);

    const threeTurns = [
      segment(4, "grace", "So we agree,"),
      segment(5, "ada", "no launch before the audit."),
      segment(6, "grace", "Agreed. I'll book the auditor."),
    ];
    const quoteWithMiddle = (middle: string) =>
      callQuoteMatches({
        ...MATCHING,
        segments: threeTurns,
        turns: [
          { name: "Grace Hopper", text: "agree," },
          { name: "Ada Lovelace", text: middle },
          { name: "Grace Hopper", text: "Agreed." },
        ],
      });

    expect(quoteWithMiddle("no launch before the audit.")).toBe(true);
    expect(quoteWithMiddle("launch before the audit.")).toBe(false);
  });

  it("refuses words that belong to the other speaker's turn", () => {
    expect(
      callQuoteMatches({
        ...MATCHING,
        turns: [
          { ...GRACE_TURN, text: "Agreed." },
          { ...ADA_TURN, text: "no launch" },
        ],
      }),
    ).toBe(false);
  });

  it("refuses a source that does not line up with the call or its segments", () => {
    expect(callQuoteMatches({ ...MATCHING, source: { ...SOURCE, postId: "post-2" } })).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, source: { ...SOURCE, startMs: 9000 } })).toBe(false);
    expect(
      callQuoteMatches({ ...MATCHING, source: { ...SOURCE, spokenAt: ORIGIN_MS + 9100 } }),
    ).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, source: { ...SOURCE, toSeq: 7 } })).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, segments: SEGMENTS.slice(1) })).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, segments: [] })).toBe(false);
    expect(
      callQuoteMatches({ ...MATCHING, call: { postId: "post-1", timelineOriginMs: null } }),
    ).toBe(false);
  });

  it("accepts a quote that names no conversation only for a call that has none", () => {
    const unscoped = { ...SOURCE, postId: null };
    const pairCall = { postId: null, timelineOriginMs: BigInt(ORIGIN_MS) };

    expect(callQuoteMatches({ ...MATCHING, source: unscoped, call: pairCall })).toBe(true);
    expect(callQuoteMatches({ ...MATCHING, source: unscoped })).toBe(false);
    expect(callQuoteMatches({ ...MATCHING, call: pairCall })).toBe(false);
  });

  it("accepts a quote without a spoken time only when the call has no timeline origin", () => {
    const unanchored = { ...SOURCE, spokenAt: null };

    expect(
      callQuoteMatches({
        ...MATCHING,
        source: unanchored,
        call: { postId: "post-1", timelineOriginMs: null },
      }),
    ).toBe(true);
    expect(callQuoteMatches({ ...MATCHING, source: unanchored })).toBe(false);
  });
});

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface SeedTranscriptOptions {
  readonly postId?: string;
  readonly teamId?: string;
  readonly timelineOriginMs?: bigint | null;
}

const seedGuest = Effect.fn("test.seedGuest")(function* (callId: string, guestName: string) {
  const db = yield* PrismaService;

  return yield* db.callParticipant.create({
    data: { callId, kind: "guest", identity: `guest:${createId()}`, guestName },
  });
});

const seedTranscript = Effect.fn("test.seedTranscript")(function* ({
  timelineOriginMs = BigInt(ORIGIN_MS),
  ...placement
}: SeedTranscriptOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({
    callId,
    status: "live",
    startedAt: new Date(ORIGIN_MS),
    ...placement,
  });

  yield* db.call.update({ where: { id: callId }, data: { timelineOriginMs } });

  const listen = yield* db.callListenSession.create({
    data: { callId, runId: createId(), startedAt: new Date(ORIGIN_MS) },
  });
  const grace = yield* seedGuest(callId, GRACE.guestName);
  const ada = yield* seedGuest(callId, ADA.guestName);

  yield* db.callTranscriptSegment.createMany({
    data: SEGMENTS.map(({ seq, participantId, startMs, endMs, text }) => ({
      callId,
      transcriptVersion: 0,
      seq,
      participantId: participantId === "grace" ? grace.id : ada.id,
      listenSessionId: listen.id,
      trackSid: "TR_mic",
      startMs,
      endMs,
      text,
      wordCount: text.split(" ").length,
    })),
  });

  const source = { ...SOURCE, id: callId, postId: call.postId };

  return { source, quote: makeCallQuoteNode({ source, turns: MATCHING.turns }) };
});

const quoteDocument = (quote: ReturnType<typeof makeCallQuoteNode>) => ({
  type: "doc",
  content: [quote, { type: "paragraph", content: [{ type: "text", text: "On the record." }] }],
});

describe("verifyCallQuote", () => {
  it.effect(
    "reads the persisted segments and counts the quoted turns",
    Effect.fn(
      function* () {
        const { quote, source } = yield* seedTranscript();

        const result = yield* verifyCallQuote({ quote, source });

        expect(result.turnCount).toBe(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "fails when a quoted turn was edited after it was built",
    Effect.fn(
      function* () {
        const { source } = yield* seedTranscript();
        const edited = makeCallQuoteNode({
          source,
          turns: [GRACE_TURN, { ...ADA_TURN, text: "I'll never book it." }],
        });

        const error = yield* verifyCallQuote({ quote: edited, source }).pipe(Effect.flip);

        expect(error._tag).toBe("CallQuoteMismatchError");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote without a spoken time from a call that has no timeline origin",
    Effect.fn(
      function* () {
        const { source } = yield* seedTranscript({ timelineOriginMs: null });
        const unanchored = { ...source, spokenAt: null };
        const quote = makeCallQuoteNode({ source: unanchored, turns: MATCHING.turns });

        const result = yield* verifyCallQuote({ quote, source: unanchored });

        expect(result.turnCount).toBe(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "fails a quote without a spoken time from a call that has a timeline origin",
    Effect.fn(
      function* () {
        const { source } = yield* seedTranscript();
        const unanchored = { ...source, spokenAt: null };
        const quote = makeCallQuoteNode({ source: unanchored, turns: MATCHING.turns });

        const error = yield* verifyCallQuote({ quote, source: unanchored }).pipe(Effect.flip);

        expect(error._tag).toBe("CallQuoteMismatchError");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "checks a quote of a 1:1 call, which names no conversation, against its transcript",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { quote, source } = yield* seedTranscript();
        const [dmMemberAId, dmMemberBId] = Array.sort(
          [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
          Order.string,
        );

        yield* db.call.update({
          where: { id: source.id },
          data: { teamId: null, postId: null, dmMemberAId, dmMemberBId },
        });

        const pairSource = { ...source, postId: null };
        const pairQuote = makeCallQuoteNode({ source: pairSource, turns: MATCHING.turns });
        const result = yield* verifyCallQuote({ quote: pairQuote, source: pairSource });
        const named = yield* verifyCallQuote({ quote, source }).pipe(Effect.flip);

        expect(result).toEqual({ source: "transcript", callId: source.id, turnCount: 2 });
        expect(named._tag).toBe("CallQuoteMismatchError");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote of a circle call that names no conversation",
    Effect.fn(
      function* () {
        const { source } = yield* seedTranscript();
        const unscoped = { ...source, postId: null };
        const quote = makeCallQuoteNode({ source: unscoped, turns: MATCHING.turns });

        const error = yield* verifyCallQuote({ quote, source: unscoped }).pipe(Effect.flip);

        expect(error._tag).toBe("CallQuoteMismatchError");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const unreadableCall = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a call you can read",
});

const seedPairLine = () => seedDmCallLine({ callerId: BRUNO_MEMBER_ID, calleeId: FABIA_MEMBER_ID });

describe("validateDmQuotes with call quotes", () => {
  it.effect(
    "accepts a line of the pair's call from either person, sent to the other",
    Effect.fn(
      function* () {
        const { callId, quote } = yield* seedPairLine();
        const content = quoteDocument(quote);

        const fromBruno = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: FABIA_MEMBER_ID, ctx: BRUNO_CTX }),
        );
        const fromFabia = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: BRUNO_MEMBER_ID, ctx: FABIA_CTX }),
        );

        expect(fromBruno).toEqual({
          content,
          callQuotes: [{ source: "transcript", callId, turnCount: 1 }],
        });
        expect(fromFabia).toEqual(fromBruno);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses the same quote in any other direct message",
    Effect.fn(
      function* () {
        const { quote } = yield* seedPairLine();
        const content = quoteDocument(quote);

        const toOutsider = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: AUSTIN_MEMBER_ID, ctx: BRUNO_CTX }),
        ).pipe(Effect.exit);
        const fromOutsider = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: BRUNO_MEMBER_ID, ctx: AUSTIN_CTX }),
        ).pipe(Effect.exit);
        const toSelf = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: BRUNO_MEMBER_ID, ctx: BRUNO_CTX }),
        ).pipe(Effect.exit);

        expect(Equal.equals(toOutsider, Exit.fail(unreadableCall))).toBe(true);
        expect(Equal.equals(fromOutsider, Exit.fail(unreadableCall))).toBe(true);
        expect(Equal.equals(toSelf, Exit.fail(unreadableCall))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a circle call's quote in a direct message, even between two of its members",
    Effect.fn(
      function* () {
        const { quote } = yield* seedTranscript();

        const result = yield* runInServerTransaction(
          validateDmQuotes({
            content: quoteDocument(quote),
            partnerMemberId: FABIA_MEMBER_ID,
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableCall))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses words the pair's call never heard",
    Effect.fn(
      function* () {
        const { source, speakerName } = yield* seedPairLine();
        const altered = makeCallQuoteNode({
          source,
          turns: [{ name: speakerName, text: DM_CALL_LINE.replace("no launch", "launch") }],
        });

        const result = yield* runInServerTransaction(
          validateDmQuotes({
            content: quoteDocument(altered),
            partnerMemberId: FABIA_MEMBER_ID,
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quoted words must match the call transcript",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a quote the message already holds unchecked on an edit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { callId, quote } = yield* seedPairLine();
        const content = quoteDocument(quote);

        yield* db.callTranscriptSegment.updateMany({
          where: { callId },
          data: { text: "A corrected transcript line." },
        });

        const kept = yield* runInServerTransaction(
          validateDmQuotes({
            content,
            storedContent: content,
            partnerMemberId: FABIA_MEMBER_ID,
            ctx: BRUNO_CTX,
          }),
        );
        const added = yield* runInServerTransaction(
          validateDmQuotes({ content, partnerMemberId: FABIA_MEMBER_ID, ctx: BRUNO_CTX }),
        ).pipe(Effect.exit);

        expect(kept).toEqual({ content, callQuotes: [] });
        expect(Exit.isFailure(added)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("validateQuotes with call quotes", () => {
  it.effect(
    "returns the call quotes it validated",
    Effect.fn(
      function* () {
        const { quote, source } = yield* seedTranscript();
        const result = yield* runInServerTransaction(
          validateQuotes({ content: quoteDocument(quote), ctx: BRUNO_CTX }),
        );

        expect(result).toEqual({
          count: 1,
          callQuotes: [{ source: "transcript", callId: source.id, turnCount: 2 }],
          content: quoteDocument(quote),
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote of a call in a circle the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          select: { id: true, teamId: true },
        });
        const { quote } = yield* seedTranscript({ postId: post.id, teamId: post.teamId });

        const result = yield* runInServerTransaction(
          validateQuotes({ content: quoteDocument(quote), ctx: BRUNO_CTX }),
        ).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quotes must reference a call you can read",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("a quote of a 1:1 call in a circle conversation", () => {
  it.effect(
    "is refused for both people of the pair",
    Effect.fn(
      function* () {
        const { quote } = yield* seedPairLine();
        const content = quoteDocument(quote);

        const fromBruno = yield* runInServerTransaction(
          validateQuotes({ content, ctx: BRUNO_CTX }),
        ).pipe(Effect.exit);
        const fromFabia = yield* runInServerTransaction(
          validateQuotes({ content, ctx: FABIA_CTX }),
        ).pipe(Effect.exit);

        expect(Equal.equals(fromBruno, Exit.fail(unreadableCall))).toBe(true);
        expect(Equal.equals(fromFabia, Exit.fail(unreadableCall))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment with a call quote", () => {
  it.effect(
    "captures call_quote_posted once the reply is written",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const { quote, source } = yield* seedTranscript();
        const id = createId();
        const now = Date.now();

        yield* runInServerTransaction(
          commentServerMutators.create.effect({
            args: {
              id,
              postId: source.postId,
              content: quoteDocument(quote),
              createdAt: now,
              eventId: createUlid(now),
              threadSubscriberId: createId(),
              postSubscriberId: createId(),
            },
            ctx: BRUNO_CTX,
          }),
        );

        const events = yield* posthog.getCapturedEvents;

        expect(events.find(({ event }) => event === "call_quote_posted")).toMatchObject({
          properties: {
            call_id: source.id,
            destination: "conversation",
            source: "transcript",
            turn_count: 2,
            participant_kind: "member",
            $insert_id: `quote-${id}-0`,
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "checks the transcript inside the mutator's own transaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { quote, source } = yield* seedTranscript();
        const id = createId();
        const now = Date.now();

        yield* runMutator(commentServerMutators.create, {
          args: {
            id,
            postId: source.postId,
            content: quoteDocument(quote),
            createdAt: now,
            eventId: createUlid(now),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
