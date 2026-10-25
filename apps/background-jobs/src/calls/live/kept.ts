import type { CallTranscriptSegmentWire } from "@reintersect/effect/schema/callLive";
import type { EchoGateReads, OpenCommitment } from "./echoReads";
import type { OnLiveSegmentOptions } from "./types";
import {
  AgentMemory,
  COUNTERPART_PROMISE_TAG,
  memoryTokens,
  tokenJaccard,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { parseCallIdentity } from "@reintersect/effect/calls";
import { Array, Clock, Effect, Match, Option, Order, pipe } from "effect";
import { keepCounterpartPromise } from "#calls/counterparts/keep";
import { openCounterpartPromises, speakerCounterpartNames } from "#calls/counterparts/promises";
import { safeText, timelineOrigin } from "#memory/callTurns";
import { SearchSyncScheduler } from "#services/searchSync";
import {
  COUNTERPART_KEPT_MIN_OVERLAP,
  COUNTERPART_KEPT_MIN_SHARED_WORDS,
  COUNTERPART_KEPT_PHRASES,
  ECHO_KEPT_MIN_JACCARD,
  KEPT_PHRASES,
} from "./constants";
import { withoutCommitmentOwner } from "./echoCopy";
import { counterpartKeptOverlap } from "./keptWords";

const CURLY_APOSTROPHE = /[\u2018\u2019]/gu;

const phrasePattern = (phrases: ReadonlyArray<string>) =>
  new RegExp(`(?:^|[^\\p{L}\\p{N}'])(?:${phrases.join("|")})(?:$|[^\\p{L}\\p{N}'])`, "u");

const KEPT_PATTERN = phrasePattern(KEPT_PHRASES);

const COUNTERPART_KEPT_PATTERN = phrasePattern(COUNTERPART_KEPT_PHRASES);

const normalizedSpeech = (text: string) => text.replace(CURLY_APOSTROPHE, "'").toLowerCase();

export const hasKeptPhrase = (text: string) => KEPT_PATTERN.test(normalizedSpeech(text));

export const hasCounterpartKeptPhrase = (text: string) =>
  COUNTERPART_KEPT_PATTERN.test(normalizedSpeech(text));

interface ScoredCommitment {
  readonly commitment: OpenCommitment;
  readonly score: number;
}

const byScoreDescending = Order.reverse(
  Order.mapInput(Order.number, ({ score }: ScoredCommitment) => score),
);

export interface DetectKeptOptions {
  readonly commitments: ReadonlyArray<OpenCommitment>;
  readonly text: string;
}

export const detectKept = ({ commitments, text }: DetectKeptOptions) => {
  if (!hasKeptPhrase(text)) return Option.none<OpenCommitment>();

  const spoken = memoryTokens(normalizedSpeech(text));

  return pipe(
    commitments,
    Array.map(
      (commitment): ScoredCommitment => ({
        commitment,
        score: tokenJaccard(spoken, memoryTokens(withoutCommitmentOwner(commitment.text))),
      }),
    ),
    Array.filter(({ score }) => score >= ECHO_KEPT_MIN_JACCARD),
    Array.sort(byScoreDescending),
    Array.head,
    Option.map(({ commitment }) => commitment),
  );
};

interface OverlappingPromise {
  readonly coefficient: number;
  readonly commitment: OpenCommitment;
  readonly shared: number;
}

const byOverlapDescending = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ coefficient }: OverlappingPromise) => coefficient)),
  Order.reverse(Order.mapInput(Order.number, ({ shared }: OverlappingPromise) => shared)),
);

export const detectCounterpartKept = ({ commitments, text }: DetectKeptOptions) => {
  if (!hasCounterpartKeptPhrase(text)) return Option.none<OpenCommitment>();

  return pipe(
    commitments,
    Array.map(
      (commitment): OverlappingPromise => ({
        commitment,
        ...counterpartKeptOverlap(commitment.text, text),
      }),
    ),
    Array.filter(
      ({ coefficient, shared }) =>
        shared >= COUNTERPART_KEPT_MIN_SHARED_WORDS && coefficient >= COUNTERPART_KEPT_MIN_OVERLAP,
    ),
    Array.sort(byOverlapDescending),
    Array.head,
    Option.map(({ commitment }) => commitment),
  );
};

export interface KeptMatch {
  readonly commitment: OpenCommitment;
  readonly speakerMemberId: string | null;
}

export interface FindKeptOptions {
  readonly event: OnLiveSegmentOptions;
  readonly reads: EchoGateReads;
}

interface MemberKeptOptions extends FindKeptOptions {
  readonly memberId: string;
}

const memberKept = Effect.fn("calls.live.memberKept")(function* ({
  event,
  memberId,
  reads,
}: MemberKeptOptions) {
  const { organizationId, segment, teamId } = event;

  if (!hasKeptPhrase(segment.text)) return Option.none<KeptMatch>();

  const commitments = yield* reads.openCommitmentsFor({ memberId, organizationId, teamId });

  return Option.map(
    detectKept({ commitments, text: segment.text }),
    (commitment): KeptMatch => ({ commitment, speakerMemberId: memberId }),
  );
});

const counterpartKept = Effect.fn("calls.live.counterpartKept")(
  function* (event: OnLiveSegmentOptions) {
    const { callId, organizationId, segment, teamId } = event;

    if (!hasCounterpartKeptPhrase(segment.text)) return Option.none<KeptMatch>();

    const names = yield* speakerCounterpartNames({ participantId: segment.participantId, teamId });
    const promises = yield* openCounterpartPromises({
      excludeCallId: callId,
      names,
      organizationId,
      teamId,
    });

    return Option.map(
      detectCounterpartKept({ commitments: promises, text: segment.text }),
      (commitment): KeptMatch => ({ commitment, speakerMemberId: null }),
    );
  },
  (effect, { callId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read counterpart promises for a live segment", {
          callId,
          cause,
        }).pipe(Effect.as(Option.none<KeptMatch>())),
      ),
    ),
);

export const findKept = Effect.fn("calls.live.findKept")(function* ({
  event,
  reads,
}: FindKeptOptions) {
  const speaker = parseCallIdentity(event.segment.participantIdentity);

  if (Option.isNone(speaker)) return Option.none<KeptMatch>();

  const { id, kind } = speaker.value;

  return yield* Match.value(kind).pipe(
    Match.when("member", () => memberKept({ event, memberId: id, reads })),
    Match.whenOr("guest", "external", () => counterpartKept(event)),
    Match.when("voice", () =>
      Option.match(Option.fromNullable(event.segment.memberId), {
        onSome: (memberId) => memberKept({ event, memberId, reads }),
        onNone: () => counterpartKept(event),
      }),
    ),
    Match.when("agent", () => Effect.succeed(Option.none<KeptMatch>())),
    Match.exhaustive,
  );
});

export interface RecordKeptOptions {
  readonly callId: string;
  readonly memoryId: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly segment: CallTranscriptSegmentWire;
  readonly speakerMemberId: string | null;
  readonly transcriptVersion: number;
}

export const recordKept = Effect.fn("calls.live.recordKept")(function* ({
  callId,
  memoryId,
  organizationId,
  postId,
  segment,
  speakerMemberId,
  transcriptVersion,
}: RecordKeptOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      createdAt: true,
      startedAt: true,
      timelineOriginMs: true,
      teamId: true,
      createdBy: { select: { id: true, userId: true } },
    },
  });
  const promise = yield* db.agentMemory.findUnique({
    where: { id: memoryId },
    select: { tag: true },
  });
  const keptAt = new Date(yield* Clock.currentTimeMillis);
  const provenance = {
    source: {
      sourceKind: "call" as const,
      callId,
      postId,
      transcriptVersion,
      segment: { id: segment.id, seq: segment.seq, startMs: segment.startMs },
    },
    authorMemberId: speakerMemberId,
    observedAt: new Date(timelineOrigin(call) + segment.startMs),
    quote: safeText(segment.text),
  };

  if (Option.exists(Option.fromNullable(promise), ({ tag }) => tag === COUNTERPART_PROMISE_TAG)) {
    return yield* keepCounterpartPromise({
      callId,
      keptAt,
      memoryId,
      organizationId,
      provenance,
      subject: {
        memberId: call.createdBy.id,
        orgId: organizationId,
        userId: call.createdBy.userId,
        circleId: call.teamId ?? undefined,
      },
      via: "call",
    });
  }

  yield* agentMemory.markKept({ keptAt, memoryId, organizationId, provenance });
  yield* searchSync.scheduleMemorySync(memoryId);
});
