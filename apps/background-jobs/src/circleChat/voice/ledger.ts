import type { Prisma } from "@reintersect/database";
import type { CircleAgentOutcome, CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type {
  VoiceHolder,
  VoiceHolding,
  VoiceOwnRow,
  VoiceSpeaker,
  VoiceTakenByOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option, Order, pipe } from "effect";
import { VoiceUnit } from "./types.ts";

export const VOICE_QUIET = Duration.minutes(30);

export const VOICE_POSTING_OUTCOMES = [
  "answer",
  "reaction",
  "report",
  "chat",
  "pointer",
  "call",
  "decision",
  "run",
  "handoff",
] as const satisfies ReadonlyArray<CircleAgentOutcome>;

export const VOICE_EXPLICIT_POSTING_OUTCOMES = [
  "failed",
  "no_model",
] as const satisfies ReadonlyArray<CircleAgentOutcome>;

export const PERSON_TURN_TRIGGERS: ReadonlyArray<CircleAgentTrigger> = [
  "explicit",
  "implicit",
  "checkBack",
  "runReport",
];

const EVER = new Date(0);

const LATEST_FIRST = Order.reverse(Order.mapInput(Order.Date, ({ at }: VoiceHolding) => at));

export const voiceSince = (unit: VoiceUnit, now: Date) =>
  VoiceUnit.$match(unit, {
    Conversation: () => new Date(now.getTime() - Duration.toMillis(VOICE_QUIET)),
    Message: () => EVER,
  });

const ownIds = (own: VoiceOwnRow | undefined, by: VoiceHolder) =>
  pipe(
    Option.fromNullable(own),
    Option.filter((row) => row.by === by),
    Option.match({ onNone: () => [], onSome: ({ id }) => [id] }),
  );

const turnSubject = (unit: VoiceUnit) =>
  VoiceUnit.$match(unit, {
    Conversation: ({ postId }) => ({ postId }) satisfies Prisma.CircleAgentTurnWhereInput,
    Message: ({ messageId }) =>
      ({ sourceReplyId: messageId }) satisfies Prisma.CircleAgentTurnWhereInput,
  });

const proactiveSubject = (unit: VoiceUnit) =>
  VoiceUnit.$match(unit, {
    Conversation: ({ postId }) =>
      ({ postId, kind: { not: "run_steer" } }) satisfies Prisma.ProactiveMessageWhereInput,
    Message: ({ messageId }) =>
      ({
        OR: [{ anchorMessageId: messageId }, { messageId }],
      }) satisfies Prisma.ProactiveMessageWhereInput,
  });

const hintSubject = (unit: VoiceUnit) =>
  VoiceUnit.$match(unit, {
    Conversation: ({ postId }) => ({ reply: { postId } }) satisfies Prisma.PostReplyHintWhereInput,
    Message: ({ messageId }) => ({ replyId: messageId }) satisfies Prisma.PostReplyHintWhereInput,
  });

const annotatedMessage = (unit: VoiceUnit) =>
  VoiceUnit.$match(unit, {
    Conversation: () => Option.none<string>(),
    Message: ({ messageId }) => Option.some(messageId),
  });

const openTurnHolds = (speaker: VoiceSpeaker) =>
  Match.value(speaker).pipe(
    Match.when("why_note", () => ({ status: "acting" }) satisfies Prisma.CircleAgentTurnWhereInput),
    Match.when(
      "hint",
      () =>
        ({
          OR: [
            { status: "acting" },
            { status: "pending", trigger: { in: [...PERSON_TURN_TRIGGERS] } },
          ],
        }) satisfies Prisma.CircleAgentTurnWhereInput,
    ),
    Match.orElse(
      () => ({ status: { in: ["pending", "acting"] } }) satisfies Prisma.CircleAgentTurnWhereInput,
    ),
  );

const NO_HOLDING = Effect.succeed(Option.none<VoiceHolding>());

export const voiceTakenBy = Effect.fn("circleChat.voice.takenBy")(function* ({
  unit,
  since,
  speaker,
  own,
}: VoiceTakenByOptions) {
  const db = yield* PrismaService;

  const turn = db.circleAgentTurn
    .findFirst({
      where: {
        ...turnSubject(unit),
        id: { notIn: ownIds(own, "agent_turn") },
        OR: [
          { ...openTurnHolds(speaker), createdAt: { gt: since } },
          {
            status: "completed",
            completedAt: { gt: since },
            OR: [
              { outcome: { in: [...VOICE_POSTING_OUTCOMES] } },
              { outcome: { in: [...VOICE_EXPLICIT_POSTING_OUTCOMES] }, trigger: "explicit" },
            ],
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, completedAt: true },
    })
    .pipe(
      Effect.map((row) =>
        Option.map(
          Option.fromNullable(row),
          ({ completedAt, createdAt }): VoiceHolding => ({
            by: "agent_turn",
            at: completedAt ?? createdAt,
          }),
        ),
      ),
    );
  const proactive = db.proactiveMessage
    .findFirst({
      where: {
        ...proactiveSubject(unit),
        id: { notIn: ownIds(own, "proactive") },
        createdAt: { gt: since },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    })
    .pipe(
      Effect.map((row) =>
        Option.map(
          Option.fromNullable(row),
          ({ createdAt }): VoiceHolding => ({ by: "proactive", at: createdAt }),
        ),
      ),
    );
  const answeredHint = db.postReplyHint
    .findFirst({
      where: {
        ...hintSubject(unit),
        id: { notIn: ownIds(own, "hint") },
        status: "answered",
        updatedAt: { gt: since },
      },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    })
    .pipe(
      Effect.map((row) =>
        Option.map(
          Option.fromNullable(row),
          ({ updatedAt }): VoiceHolding => ({ by: "hint", at: updatedAt }),
        ),
      ),
    );
  const hint = speaker === "ambient" ? NO_HOLDING : answeredHint;
  const whyNote = Effect.transposeMapOption(annotatedMessage(unit), (commentId) =>
    db.referenceContext.findFirst({
      where: {
        commentId,
        id: { notIn: ownIds(own, "why_note") },
        status: "ready",
        updatedAt: { gt: since },
      },
      orderBy: { updatedAt: "desc" },
      select: { generatedAt: true, updatedAt: true },
    }),
  ).pipe(
    Effect.map((row) =>
      Option.map(
        Option.flatMap(row, Option.fromNullable),
        ({ generatedAt, updatedAt }): VoiceHolding => ({
          by: "why_note",
          at: generatedAt ?? updatedAt,
        }),
      ),
    ),
  );

  const found = yield* Effect.all([turn, proactive, hint, whyNote], { concurrency: "unbounded" });
  const held = pipe(Array.getSomes(found), Array.sort(LATEST_FIRST), Array.head);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.voice.unit": unit._tag,
    "circle_chat.voice.held_by": Option.match(held, {
      onNone: () => "none",
      onSome: ({ by }) => by,
    }),
  });

  return held;
});
