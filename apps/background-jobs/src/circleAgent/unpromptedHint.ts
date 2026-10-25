import type { Prisma } from "@reintersect/database";
import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import type { Queue } from "bullmq";
import type { UnpromptedHintMaterial, UnpromptedHintSource } from "./contextTypes";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Option, Schedule, Schema, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { VOICE_QUIET } from "#circleChat/voice/ledger";
import { GetQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { ANSWER_REPLY_QUESTION_JOB, replyHintKey } from "#jobDefinitions/answerReplyQuestion";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const REPLY_HINT_WAIT = Duration.seconds(20);

const REPLY_HINT_POLL = Duration.seconds(1);

const RECENT_HINT_MESSAGES = 3;

const PENDING_JOB_STATES = ["waiting", "active", "delayed", "prioritized", "waiting-children"];

const PERSON_MESSAGE = {
  ...PUBLISHED_COMMENT,
  internal: false,
  author: { kind: "member" },
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const HINT_MESSAGE_SELECT = { id: true, createdAt: true } as const;

const NO_HINT = Option.none<UnpromptedHintMaterial>();

interface HintMessage {
  readonly id: string;
  readonly createdAt: Date;
}

interface HintRow {
  readonly replyId: string;
  readonly status: string;
  readonly answer: string | null;
  readonly citations: unknown;
}

interface HintProgress {
  readonly rows: ReadonlyArray<HintRow>;
  readonly generating: boolean;
}

interface HintMessagesOptions {
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly since: Date;
}

const hintMessages = Effect.fn("circleAgent.unprompted.hintMessages")(function* ({
  postId,
  anchorMessageId,
  since,
}: HintMessagesOptions) {
  const db = yield* PrismaService;

  const [anchored, recent] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findMany({
        where: { ...PERSON_MESSAGE, postId, id: { in: Option.toArray(anchorMessageId) } },
        select: HINT_MESSAGE_SELECT,
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { ...PERSON_MESSAGE, postId, createdAt: { gte: since } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: RECENT_HINT_MESSAGES,
        select: HINT_MESSAGE_SELECT,
      }),
    ],
    { concurrency: 2 },
  );

  return Array.dedupeWith([...anchored, ...recent], (left, right) => left.id === right.id);
});

const queueFailure = (error: unknown) =>
  new GetQueueError({
    jobId: ANSWER_REPLY_QUESTION_JOB,
    originalError: Option.fromNullable(error),
  });

const hintJobState = (queue: Queue, { id, createdAt }: HintMessage) =>
  Effect.tryPromise({
    try: () =>
      queue.getJob(`${ANSWER_REPLY_QUESTION_JOB}-${replyHintKey(id, createdAt.getTime())}`),
    catch: queueFailure,
  }).pipe(
    Effect.flatMap((job) =>
      Effect.transposeMapOption(Option.fromNullable(job), (found) =>
        Effect.tryPromise({ try: () => found.getState(), catch: queueFailure }),
      ),
    ),
  );

const hintJobsPending = Effect.fn("circleAgent.unprompted.hintJobsPending")(
  function* (messages: ReadonlyArray<HintMessage>) {
    const jobs = yield* BackgroundJobs;

    const queue = yield* jobs.getQueue(ANSWER_REPLY_QUESTION_JOB);
    const states = yield* Effect.forEach(messages, (message) => hintJobState(queue, message), {
      concurrency: "unbounded",
    });

    return Array.some(Array.getSomes(states), (state) => Array.contains(PENDING_JOB_STATES, state));
  },
  (effect) =>
    effect.pipe(
      Effect.catchTag("GetQueueError", (cause) =>
        Effect.logWarning("Couldn't read the reply hint jobs, so the turn doesn't wait", {
          cause,
        }).pipe(Effect.as(false)),
      ),
    ),
);

const readHints = Effect.fn("circleAgent.unprompted.readHints")(function* (
  messages: ReadonlyArray<HintMessage>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.postReplyHint.findMany({
    where: { replyId: { in: Array.map(messages, ({ id }) => id) } },
    select: { replyId: true, status: true, answer: true, citations: true },
  });
  const unwritten = Array.filter(
    messages,
    ({ id }) => !Array.some(rows, ({ replyId }) => replyId === id),
  );
  const generating = yield* Effect.if(Array.isNonEmptyReadonlyArray(unwritten), {
    onTrue: () => hintJobsPending(unwritten),
    onFalse: () => Effect.succeed(false),
  });

  return { rows, generating } satisfies HintProgress;
});

const untilWritten = Schedule.spaced(REPLY_HINT_POLL).pipe(
  Schedule.jittered,
  Schedule.upTo(REPLY_HINT_WAIT),
  Schedule.zipRight(Schedule.recurWhile(({ generating }: HintProgress) => generating)),
);

const hintSource = (citation: PostReplyHintCitation): UnpromptedHintSource =>
  citation.kind === "decision"
    ? {
        label: `Decision: ${promptContextValue(citation.title)}`,
        link: Option.some(citation.permalink),
      }
    : {
        label: promptContextValue(citation.sourceLabel ?? citation.text),
        link: Option.fromNullable(citation.permalink),
      };

const hintMaterial = ({ answer, citations }: HintRow) =>
  Option.map(
    Option.filter(Option.fromNullable(answer), (text) => String.isNonEmpty(String.trim(text))),
    (text): UnpromptedHintMaterial => ({
      answer: text,
      sources: Array.map(
        Option.getOrElse(Schema.decodeUnknownOption(PostReplyHintCitationsSchema)(citations), () =>
          Array.empty<PostReplyHintCitation>(),
        ),
        hintSource,
      ),
    }),
  );

const answeredHintFor = (rows: ReadonlyArray<HintRow>, messageId: string) =>
  Array.findFirst(rows, (row) =>
    Option.flatMap(
      Option.liftPredicate(
        row,
        ({ replyId, status }) => replyId === messageId && status === "answered",
      ),
      hintMaterial,
    ),
  );

export interface LoadUnpromptedHintOptions {
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly asOf: Date;
}

export const loadUnpromptedHint = Effect.fn("circleAgent.unprompted.hint")(function* ({
  payload,
  asOf,
}: LoadUnpromptedHintOptions) {
  const { anchor, origin } = payload;

  if (anchor._tag !== "Thread" || origin._tag !== "Proactive") return NO_HINT;

  const messages = yield* hintMessages({
    postId: anchor.postId,
    anchorMessageId: anchor.anchorMessageId,
    since: new Date(asOf.getTime() - Duration.toMillis(VOICE_QUIET)),
  });

  if (!Array.isNonEmptyReadonlyArray(messages)) return NO_HINT;

  const startedAt = yield* Clock.currentTimeMillis;
  const progress = yield* readHints(messages).pipe(Effect.repeat(untilWritten));
  const finishedAt = yield* Clock.currentTimeMillis;
  const hint = Array.findFirst(messages, ({ id }) => answeredHintFor(progress.rows, id));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.hint_messages": messages.length,
    "circle_agent.hint_waited_ms": finishedAt - startedAt,
    "circle_agent.hint_still_generating": progress.generating,
    "circle_agent.hint_found": Option.isSome(hint),
  });

  return hint;
});
