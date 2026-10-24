import type {
  AmbientCheck,
  AmbientLoggedVerdict,
  AmbientPolicy,
  AmbientWindowBounds,
} from "./types.ts";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { CircleAgentLevelSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Order, Schema } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import { acceptsAmbient } from "./accept.ts";
import { AMBIENT_JEV_QUESTIONS_VERSION } from "./questions.ts";

const AMBIENT_PASS = "ambient";

const AMBIENT_PIPELINE = "ambient";

const AMBIENT_PROMPT_NAME = "ambient_jev";

const JEV_PROVIDER = "jev";

const RULES_PROVIDER = "rules";

const Score = Schema.Number.pipe(Schema.between(0, 1));

export const AmbientPassOutputSchema = Schema.Struct({
  verdict: Schema.Literal("below", "jev_failed", "budget"),
  reason: Schema.String,
  scene: Schema.Null,
  level: CircleAgentLevelSchema,
  thresholds: Schema.Struct({ look: Score, handledMax: Score, socialMax: Score }),
  questionsVersion: Schema.String,
  conversations: Schema.Array(
    Schema.Struct({
      postId: Schema.String,
      anchorMessageId: Schema.String,
      newMessages: Schema.Number,
      answers: Schema.NullOr(
        Schema.Struct({
          ask: Score,
          revisit: Score,
          incident: Score,
          to_agent: Score,
          handled: Score,
          social: Score,
        }),
      ),
      accepted: Schema.Boolean,
      failure: Schema.NullOr(Schema.String),
    }),
  ),
});

export type AmbientPassOutput = typeof AmbientPassOutputSchema.Type;

const answered = (checks: ReadonlyArray<AmbientCheck>) =>
  Array.filterMap(checks, (check) =>
    check._tag === "Answered" ? Option.some(check.verdict) : Option.none(),
  );

export interface WriteAmbientLogOptions {
  readonly policy: AmbientPolicy;
  readonly requestKey: string;
  readonly window: AmbientWindowBounds;
  readonly nowMs: number;
  readonly verdict: AmbientLoggedVerdict;
  readonly reason: string;
  readonly checks: ReadonlyArray<AmbientCheck>;
}

export const writeAmbientLog = Effect.fn("circleChat.ambient.log")(function* ({
  policy,
  requestKey,
  window,
  nowMs,
  verdict,
  reason,
  checks,
}: WriteAmbientLogOptions) {
  const db = yield* PrismaService;

  const verdicts = answered(checks);
  const slowestMs = Array.match(
    Array.map(verdicts, ({ latencyMs }) => Math.round(latencyMs)),
    {
      onEmpty: () => null,
      onNonEmpty: (latencies) => Array.max(latencies, Order.number),
    },
  );
  const output: AmbientPassOutput = {
    verdict,
    reason,
    scene: null,
    level: policy.level,
    thresholds: policy.thresholds,
    questionsVersion: AMBIENT_JEV_QUESTIONS_VERSION,
    conversations: Array.map(checks, (check) => ({
      postId: check.conversation.postId,
      anchorMessageId: check.conversation.anchor.id,
      newMessages: HashSet.size(check.conversation.messageIds),
      answers: check._tag === "Answered" ? check.verdict.answers : null,
      accepted:
        check._tag === "Answered" && acceptsAmbient(check.verdict.answers, policy.thresholds),
      failure: check._tag === "Failed" ? check.reason : null,
    })),
  };
  const row = yield* db.circleTaskLog.create({
    data: {
      teamId: policy.scope.teamId,
      task: "ambient",
      role: "primary",
      pass: AMBIENT_PASS,
      requestKey,
      day: utcDay(nowMs),
      provider: Array.isNonEmptyReadonlyArray(checks) ? JEV_PROVIDER : RULES_PROVIDER,
      pipeline: AMBIENT_PIPELINE,
      model: Option.getOrNull(Option.map(Array.head(verdicts), ({ model }) => model)),
      promptName: AMBIENT_PROMPT_NAME,
      promptVersion: AMBIENT_JEV_QUESTIONS_VERSION,
      rulesVersion: RULES_VERSION,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      privacy: Array.some(checks, ({ privacy }) => privacy),
      postIds: Array.map(checks, ({ conversation }) => conversation.postId),
      messageIds: Array.map(checks, ({ conversation }) => conversation.anchor.id),
      input: {
        window: { fromMs: window.fromMs, throughMs: window.throughMs },
        conversations: Array.map(checks, ({ conversation }) => ({
          postId: conversation.postId,
          messageIds: Array.fromIterable(conversation.messageIds),
        })),
      },
      output,
      outcome: "logged",
      latencyMs: slowestMs,
      createdAt: new Date(nowMs),
    },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.ambient.log_id": row.id,
    "circle_chat.ambient.verdict": verdict,
  });

  return row.id;
});
