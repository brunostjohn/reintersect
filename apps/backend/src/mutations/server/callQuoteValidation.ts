import type { CallParticipantDisplaySource } from "@reintersect/effect/calls";
import type { AnalyticsSession, CallQuoteSource } from "@reintersect/effect/services";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { groupTranscriptSegments } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { canonicalDmPair } from "@reintersect/effect/schema";
import {
  type CallQuoteTurn,
  callQuoteTurns,
  hasQuotedMediaNodes,
  type QuoteCallSource,
  snapToWordBoundaries,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { hasActiveTeamMemberBySession } from "@reintersect/zero/helpers";
import { Array, Effect, Option, Schema } from "effect";

const WHITESPACE_RUN_PATTERN = /\s+/gu;

const SPOKEN_AT_TOLERANCE_MS = 1000;

export const normalizeQuotedText = (text: string) =>
  text.toLowerCase().replace(WHITESPACE_RUN_PATTERN, " ").trim();

export class CallQuoteMismatchError extends Schema.TaggedError<CallQuoteMismatchError>()(
  "CallQuoteMismatchError",
  { callId: Schema.String },
) {}

interface QuotedSegment {
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly participant: CallParticipantDisplaySource;
}

interface QuotedCall {
  readonly postId: string | null;
  readonly timelineOriginMs: bigint | number | null;
}

export interface CallQuoteMatchOptions {
  readonly source: QuoteCallSource;
  readonly turns: Array.NonEmptyReadonlyArray<CallQuoteTurn>;
  readonly call: QuotedCall;
  readonly segments: ReadonlyArray<QuotedSegment>;
}

const spokenAtMatches = ({ source, call }: Pick<CallQuoteMatchOptions, "source" | "call">) =>
  Option.match(Option.fromNullable(call.timelineOriginMs), {
    onNone: () => source.spokenAt === null,
    onSome: (originMs) =>
      source.spokenAt !== null &&
      Math.abs(Number(originMs) + source.startMs - source.spokenAt) <= SPOKEN_AT_TOLERANCE_MS,
  });

interface SpokenTurn {
  readonly segments: ReadonlyArray<QuotedSegment>;
}

type TurnPlace = "only" | "first" | "middle" | "last";

const REACHES_TURN_START = new Set<TurnPlace>(["middle", "last"]);

const REACHES_TURN_END = new Set<TurnPlace>(["first", "middle"]);

const occurrences = (spoken: string, quoted: string) =>
  Array.filter(Array.range(0, spoken.length - quoted.length), (start) =>
    spoken.startsWith(quoted, start),
  );

const isWordAligned = (slice: Parameters<typeof snapToWordBoundaries>[0]) => {
  const snapped = snapToWordBoundaries(slice);

  return snapped.start === slice.start && snapped.end === slice.end;
};

interface QuotedSliceOptions {
  readonly spoken: string;
  readonly quoted: string;
  readonly place: TurnPlace;
}

const quotedSliceMatches = ({ spoken, quoted, place }: QuotedSliceOptions) =>
  quoted.length > 0 &&
  Array.some(occurrences(spoken, quoted), (start) => {
    const end = start + quoted.length;

    return (
      (start === 0 || !REACHES_TURN_START.has(place)) &&
      (end === spoken.length || !REACHES_TURN_END.has(place)) &&
      isWordAligned({ text: spoken, start, end })
    );
  });

const turnPlace = (index: number, count: number): TurnPlace => {
  if (count === 1) return "only";
  if (index === 0) return "first";

  return index === count - 1 ? "last" : "middle";
};

const turnMatches = (turn: SpokenTurn, quoted: CallQuoteTurn, place: TurnPlace) => {
  const spoken = normalizeQuotedText(
    Array.join(
      Array.map(turn.segments, ({ text }) => text),
      " ",
    ),
  );
  const name = Option.match(Array.head(turn.segments), {
    onNone: () => null,
    onSome: ({ participant }) => displayNameForParticipant(participant),
  });

  return (
    name === quoted.name &&
    quotedSliceMatches({ spoken, quoted: normalizeQuotedText(quoted.text), place })
  );
};

export const callQuoteMatches = ({ source, turns, call, segments }: CallQuoteMatchOptions) => {
  const grouped = groupTranscriptSegments(segments);

  return (
    call.postId === source.postId &&
    spokenAtMatches({ source, call }) &&
    Option.exists(
      Array.head(segments),
      ({ seq, startMs }) => seq === source.fromSeq && startMs === source.startMs,
    ) &&
    Option.exists(Array.last(segments), ({ seq }) => seq === source.toSeq) &&
    grouped.length === turns.length &&
    Array.every(Array.zip(grouped, turns), ([turn, quoted], index) =>
      turnMatches(turn, quoted, turnPlace(index, turns.length)),
    )
  );
};

const PARTICIPANT_NAME_SELECT = {
  kind: true,
  guestName: true,
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} as const;

interface VerifyCallQuoteOptions {
  readonly quote: JSONContent;
  readonly source: QuoteCallSource;
}

export const verifyCallQuote = Effect.fn("callQuoteValidation.verify")(function* ({
  quote,
  source,
}: VerifyCallQuoteOptions) {
  const db = yield* PrismaService;

  const mismatch = () => new CallQuoteMismatchError({ callId: source.id });
  const turns = yield* callQuoteTurns(quote).pipe(Effect.mapError(mismatch));
  const call = yield* db.call
    .findUnique({
      where: { id: source.id },
      select: {
        postId: true,
        timelineOriginMs: true,
        transcriptVersion: true,
        summaryTranscriptVersion: true,
      },
    })
    .pipe(Effect.flatMap((row) => Option.fromNullable(row).pipe(Effect.mapError(mismatch))));
  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: source.id,
      transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
      seq: { gte: source.fromSeq, lte: source.toSeq },
    },
    orderBy: { seq: "asc" },
    select: {
      seq: true,
      participantId: true,
      startMs: true,
      endMs: true,
      text: true,
      participant: { select: PARTICIPANT_NAME_SELECT },
    },
  });

  if (!callQuoteMatches({ source, turns, call, segments })) return yield* mismatch();

  return { source: "transcript" as const, callId: source.id, turnCount: turns.length };
});

type ParticipantUser = NonNullable<CallParticipantDisplaySource["member"]>["user"];

interface SyncedParticipant extends Pick<CallParticipantDisplaySource, "kind" | "guestName"> {
  readonly member?: { readonly user?: ParticipantUser | undefined } | undefined;
}

export const syncedParticipantDisplay = ({
  kind,
  guestName,
  member,
}: SyncedParticipant): CallParticipantDisplaySource => ({
  kind,
  guestName,
  member: Option.getOrNull(Option.map(Option.fromNullable(member?.user), (user) => ({ user }))),
});

const verifyCallQuoteInTransaction = Effect.fn("callQuoteValidation.verifyInTransaction")(
  function* ({ quote, source }: VerifyCallQuoteOptions) {
    const tx = yield* TransactionService;

    const mismatch = () => new CallQuoteMismatchError({ callId: source.id });
    const turns = yield* callQuoteTurns(quote).pipe(Effect.mapError(mismatch));
    const call = yield* tx
      .run(builder.call.where("id", "=", source.id).one())
      .pipe(Effect.flatMap((row) => Option.fromNullable(row).pipe(Effect.mapError(mismatch))));
    const rows = yield* tx.run(
      builder.callTranscriptSegment
        .where("callId", "=", source.id)
        .where("transcriptVersion", "=", call.summaryTranscriptVersion ?? call.transcriptVersion)
        .where("seq", ">=", source.fromSeq)
        .where("seq", "<=", source.toSeq)
        .orderBy("seq", "asc")
        .related("participant", (participant) =>
          participant.related("member", (member) => member.related("user").one()).one(),
        ),
    );
    const segments = Array.filterMap(rows, ({ participant, ...segment }) =>
      Option.map(Option.fromNullable(participant), (speaker) => ({
        ...segment,
        participant: syncedParticipantDisplay(speaker),
      })),
    );

    if (segments.length !== rows.length || !callQuoteMatches({ source, turns, call, segments })) {
      return yield* mismatch();
    }

    return { source: "transcript" as const, callId: source.id, turnCount: turns.length };
  },
);

export const unreadableCallQuote = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quotes must reference a call you can read",
  });

const unmatchedCallTranscript = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quoted words must match the call transcript",
  });

interface ValidateCallQuoteOptions extends VerifyCallQuoteOptions {
  readonly ctx: SessionCtx;
}

export const validateCallQuote = Effect.fn("callQuoteValidation.validate")(function* ({
  quote,
  source,
  ctx,
}: ValidateCallQuoteOptions) {
  const tx = yield* TransactionService;

  yield* tx
    .run(
      builder.call
        .where("id", "=", source.id)
        .whereExists("team", hasActiveTeamMemberBySession(ctx))
        .one(),
    )
    .pipe(
      Effect.flatMap((row) => Option.fromNullable(row).pipe(Effect.mapError(unreadableCallQuote))),
    );

  return yield* verifyCallQuoteInTransaction({ quote, source }).pipe(
    Effect.catchTag("CallQuoteMismatchError", () => Effect.fail(unmatchedCallTranscript())),
  );
});

interface ValidateDmCallQuoteOptions extends VerifyCallQuoteOptions {
  readonly partnerMemberId: string;
  readonly ctx: SessionCtx;
}

const quotedMedia = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quotes cannot contain files or images",
  });

export const validateDmCallQuote = Effect.fn("callQuoteValidation.validateDm")(function* ({
  quote,
  source,
  partnerMemberId,
  ctx,
}: ValidateDmCallQuoteOptions) {
  const tx = yield* TransactionService;

  const [dmMemberAId, dmMemberBId] = canonicalDmPair(ctx.memberId, partnerMemberId);

  if (hasQuotedMediaNodes(quote)) return yield* quotedMedia();

  yield* tx
    .run(
      builder.call
        .where("id", "=", source.id)
        .where("organizationId", "=", ctx.orgId)
        .where("dmMemberAId", "=", dmMemberAId)
        .where("dmMemberBId", "=", dmMemberBId)
        .one(),
    )
    .pipe(
      Effect.flatMap((row) => Option.fromNullable(row).pipe(Effect.mapError(unreadableCallQuote))),
    );

  return yield* verifyCallQuoteInTransaction({ quote, source }).pipe(
    Effect.catchTag("CallQuoteMismatchError", () => Effect.fail(unmatchedCallTranscript())),
  );
});

export type PostedCallQuote =
  | { readonly source: "transcript"; readonly callId: string; readonly turnCount: number }
  | { readonly source: Exclude<CallQuoteSource, "transcript">; readonly callId: string };

interface CaptureCallQuotesPostedOptions {
  readonly session: AnalyticsSession;
  readonly messageId: string;
  readonly destination: "conversation" | "chat" | "dm";
  readonly participantKind: "member" | "guest";
  readonly callQuotes: ReadonlyArray<PostedCallQuote>;
}

export const captureCallQuotesPosted = ({
  session,
  messageId,
  destination,
  participantKind,
  callQuotes,
}: CaptureCallQuotesPostedOptions) =>
  Effect.forEach(
    callQuotes,
    (quote, index) =>
      session.capture("call_quote_posted", {
        call_id: quote.callId,
        destination,
        participant_kind: participantKind,
        ...(quote.source === "transcript"
          ? { source: quote.source, turn_count: quote.turnCount }
          : { source: quote.source }),
        $insert_id: `quote-${messageId}-${index}`,
      }),
    { discard: true },
  );
