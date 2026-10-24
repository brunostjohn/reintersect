import type {
  ConversationCard,
  ReopensInput,
  SameTopicInput,
} from "@reintersect/chat-structuring/contract";
import type { Schema } from "effect";
import type { CircleTaskResult } from "#circleChat/circleTask";
import type { PromptParts } from "#circleChat/prompts/cache";
import type { CircleScope, StructuringMessage } from "#circleChat/types";
import type {
  DecisionEvidence,
  JudgeCall,
  JudgeFailure,
  JudgeResult,
  ReopensAnswer,
  SameTopicAnswer,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Cause, Effect, Option } from "effect";
import { runCircleTask } from "#circleChat/circleTask";
import { CARD_LAST_MESSAGES } from "#circleChat/constants";
import { CARD_SELECT, toConversationCard } from "#circleChat/load/cards";
import { toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople, referencedPeople } from "#circleChat/load/people";
import { loadCardMessageRows } from "#circleChat/load/rows";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import { loadTaskRoute } from "#circleChat/route/config";
import { isRouteUnavailable } from "#circleChat/route/errors";
import {
  ReopensAnswerSchema,
  reopensPromptParts,
  SameTopicAnswerSchema,
  STRUCTURING_REOPENS_PROMPT_VERSION,
  STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
  sameTopicPromptParts,
} from "./prompts.ts";
import { recordSpend } from "./spend.ts";

export const REOPENING_RELATIONS: ReadonlyArray<ReopensAnswer["relation"]> = [
  "reopens",
  "contradicts",
];

type JudgeTask = "reopens" | "same_topic";

interface RunJudgeOptions<A, I extends Record<string, unknown>> {
  readonly scope: CircleScope;
  readonly task: JudgeTask;
  readonly schema: Schema.Schema<A, I>;
  readonly prompt: PromptParts;
  readonly promptVersion: string;
  readonly requestKey: string;
  readonly privacy: boolean;
  readonly problems: (answer: A) => ReadonlyArray<string>;
}

const judgeFailed = <A>(failure: JudgeFailure, call: Option.Option<JudgeCall>): JudgeResult<A> => ({
  _tag: "JudgeFailed",
  failure,
  call,
});

const judgeCall = (result: CircleTaskResult<unknown>, promptVersion: string): JudgeCall => ({
  provider: result.route.provider,
  model: Option.some(result.route.model),
  promptVersion,
  costUsd: result.costUsd,
  latencyMs: result.latencyMs,
  fallbackReason: result.fallbackReason,
});

const judged = <A>(result: CircleTaskResult<A>, promptVersion: string): JudgeResult<A> => {
  const call = judgeCall(result, promptVersion);

  return Option.match(
    Option.filter(result.answer, () => result.problems.length === 0),
    {
      onNone: () => judgeFailed<A>("failed", Option.some(call)),
      onSome: (answer): JudgeResult<A> => ({ _tag: "Judged", answer, call }),
    },
  );
};

interface JudgeModelFailedOptions {
  readonly task: JudgeTask;
  readonly scope: CircleScope;
}

const judgeModelFailed = <A>({ task, scope }: JudgeModelFailedOptions, error: unknown) =>
  Effect.logWarning("A proactive judge failed; Reintersect stays quiet", {
    task,
    teamId: scope.teamId,
    error: Cause.pretty(Cause.fail(error)),
  }).pipe(Effect.as(judgeFailed<A>("failed", Option.none())));

const runJudge = <A, I extends Record<string, unknown>>(options: RunJudgeOptions<A, I>) =>
  Effect.gen(function* () {
    const route = yield* loadTaskRoute(options.task);

    return yield* runCircleTask({
      spec: {
        schema: options.schema,
        prompt: {
          ...options.prompt,
          cacheKey: structuringCacheKey({ task: options.task, scopeId: options.scope.teamId }),
        },
        promptName: `circle_chat_${options.task}`,
        promptVersion: options.promptVersion,
        problems: options.problems,
      },
      route,
      context: {
        organizationId: options.scope.organizationId,
        teamId: options.scope.teamId,
        task: options.task,
        role: "primary",
        pass: "proactive",
      },
      requestKey: options.requestKey,
      privacy: options.privacy,
    }).pipe(
      Effect.tap((result) => recordSpend(options.scope.organizationId, result.costUsd)),
      Effect.map((result) => judged(result, options.promptVersion)),
      Effect.catchIf(isRouteUnavailable, () =>
        Effect.succeed(judgeFailed<A>("unavailable", Option.none())),
      ),
      Effect.catchTags({
        HttpRequestError: (error) => judgeModelFailed<A>(options, error),
        HttpResponseError: (error) => judgeModelFailed<A>(options, error),
        MalformedInput: (error) => judgeModelFailed<A>(options, error),
        UnknownError: (error) => judgeModelFailed<A>(options, error),
      }),
    );
  });

export const reopensDecisionId = ({ relation, decisionId }: ReopensAnswer) =>
  Option.liftPredicate(decisionId.trim(), () => Array.contains(REOPENING_RELATIONS, relation));

export interface JudgeReopensOptions {
  readonly scope: CircleScope;
  readonly message: StructuringMessage;
  readonly decisions: Array.NonEmptyReadonlyArray<DecisionEvidence>;
  readonly requestKey: string;
}

export const judgeReopens = Effect.fn("circleChat.proactive.judges.reopens")(function* ({
  scope,
  message,
  decisions,
  requestKey,
}: JudgeReopensOptions) {
  const input: ReopensInput = {
    message: message.message,
    decisions: Array.map(decisions, ({ decisionId, title, summary, decidedAtMs }) => ({
      id: decisionId,
      title,
      statement: summary,
      decidedAt: new Date(decidedAtMs).toISOString(),
    })),
  };
  const decisionIds = Array.map(decisions, ({ decisionId }) => decisionId);
  const people = yield* loadPeople({
    rows: [message],
    ids: [message.message.authorId, ...message.message.mentions],
  });

  return yield* runJudge({
    scope,
    task: "reopens",
    schema: ReopensAnswerSchema,
    prompt: reopensPromptParts(input, people),
    promptVersion: STRUCTURING_REOPENS_PROMPT_VERSION,
    requestKey,
    privacy: message.message.source !== "native",
    problems: ({ decisionId }) =>
      Array.contains(decisionIds, decisionId.trim())
        ? []
        : [`decisionId ${decisionId} isn't one of the listed Decisions`],
  });
});

const loadJudgeCard = Effect.fn("circleChat.proactive.judges.card")(function* (postId: string) {
  const db = yield* PrismaService;

  const row = yield* db.conversationCard.findFirst({
    where: { id: postId, post: { mergedIntoPostId: null } },
    select: CARD_SELECT,
  });

  return yield* Effect.transposeMapOption(Option.fromNullable(row), (found) =>
    loadCardMessageRows(found.id, CARD_LAST_MESSAGES).pipe(
      Effect.map((messageRows) => {
        const rows = Array.map(messageRows, toStructuringMessage);
        const card: ConversationCard = {
          ...toConversationCard(found).card,
          lastMessages: Array.map(rows, ({ message }) => message),
        };

        return { card, rows };
      }),
    ),
  );
});

export interface JudgeSameTopicOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly otherPostId: string;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const judgeSameTopic = Effect.fn("circleChat.proactive.judges.sameTopic")(function* ({
  scope,
  postId,
  otherPostId,
  requestKey,
  nowMs,
}: JudgeSameTopicOptions) {
  const loaded = Option.all([yield* loadJudgeCard(postId), yield* loadJudgeCard(otherPostId)]);

  if (Option.isNone(loaded)) return judgeFailed<SameTopicAnswer>("missing", Option.none());

  const [a, b] = loaded.value;
  const input: SameTopicInput = { a: a.card, b: b.card };
  const rows = [...a.rows, ...b.rows];
  const people = yield* loadPeople({
    rows,
    ids: referencedPeople({ messages: [], cards: [a.card, b.card] }),
  });

  return yield* runJudge({
    scope,
    task: "same_topic",
    schema: SameTopicAnswerSchema,
    prompt: sameTopicPromptParts({ input, people, at: new Date(nowMs).toISOString() }),
    promptVersion: STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
    requestKey,
    privacy: Array.some(rows, ({ message }) => message.source !== "native"),
    problems: ({ confidence }) =>
      Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
        ? []
        : ["confidence must be between 0 and 1"],
  });
});
