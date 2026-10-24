import type { RunSteerCheck, RunSteerTarget } from "./types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import {
  acceptsSteer,
  RUN_STEER_ACCEPT_MIN,
  RUN_STEER_ASIDE_MAX,
  RUN_STEER_QUESTIONS_VERSION,
} from "./questions";
import { runSteerRequestPrefix } from "./window";

const RUN_STEER_PASS = "run_steer";

const RUN_STEER_PROMPT_NAME = "run_steer_jev";

const JEV_PROVIDER = "jev";

const Score = Schema.Number.pipe(Schema.between(0, 1));

export const RunSteerPassOutputSchema = Schema.Struct({
  runId: Schema.String,
  questionsVersion: Schema.String,
  thresholds: Schema.Struct({ steersMin: Score, asideMax: Score }),
  verdicts: Schema.Array(
    Schema.Struct({
      messageId: Schema.String,
      fromOwner: Schema.Boolean,
      answers: Schema.NullOr(Schema.Struct({ steers: Score, aside: Score })),
      accepted: Schema.Boolean,
      failure: Schema.NullOr(Schema.String),
    }),
  ),
});

export type RunSteerPassOutput = typeof RunSteerPassOutputSchema.Type;

export const judgedMessageIds = Effect.fn("circleChat.runSteer.judged")(function* (
  target: RunSteerTarget,
) {
  const db = yield* PrismaService;

  const rows = yield* db.circleTaskLog.findMany({
    where: {
      task: "run_steer",
      postIds: { has: target.postId },
      requestKey: { startsWith: runSteerRequestPrefix(target.runId) },
    },
    select: { messageIds: true },
  });

  return HashSet.fromIterable(Array.flatMap(rows, ({ messageIds }) => messageIds));
});

export const storedPass = Effect.fn("circleChat.runSteer.storedPass")(function* (
  requestKey: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.findFirst({
    where: { requestKey, task: "run_steer" },
    select: { id: true, output: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ id, output }) =>
    Option.map(Schema.decodeUnknownOption(RunSteerPassOutputSchema)(output), (decoded) => ({
      id,
      output: decoded,
    })),
  );
});

export interface WriteRunSteerLogOptions {
  readonly target: RunSteerTarget;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly checks: ReadonlyArray<RunSteerCheck>;
  readonly privacy: boolean;
}

export const writeRunSteerLog = Effect.fn("circleChat.runSteer.log")(function* ({
  target,
  requestKey,
  nowMs,
  checks,
  privacy,
}: WriteRunSteerLogOptions) {
  const db = yield* PrismaService;

  const output: RunSteerPassOutput = {
    runId: target.runId,
    questionsVersion: RUN_STEER_QUESTIONS_VERSION,
    thresholds: { steersMin: RUN_STEER_ACCEPT_MIN, asideMax: RUN_STEER_ASIDE_MAX },
    verdicts: Array.map(checks, (check) => ({
      messageId: check.message.id,
      fromOwner: check.message.authorMemberId === target.ownerMemberId,
      answers: check._tag === "Answered" ? check.answers : null,
      accepted: check._tag === "Answered" && acceptsSteer(check.answers),
      failure: check._tag === "Failed" ? check.reason : null,
    })),
  };
  const model = Array.findFirst(checks, (check) =>
    check._tag === "Answered" ? Option.some(check.model) : Option.none(),
  );
  const row = yield* db.circleTaskLog.create({
    data: {
      teamId: target.circle.teamId,
      task: "run_steer",
      role: "primary",
      pass: RUN_STEER_PASS,
      requestKey,
      day: utcDay(nowMs),
      provider: JEV_PROVIDER,
      pipeline: RUN_STEER_PASS,
      model: Option.getOrNull(model),
      promptName: RUN_STEER_PROMPT_NAME,
      promptVersion: RUN_STEER_QUESTIONS_VERSION,
      rulesVersion: RULES_VERSION,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      privacy,
      postIds: [target.postId],
      messageIds: Array.map(checks, ({ message }) => message.id),
      input: {
        runId: target.runId,
        task: target.task,
        messages: Array.map(checks, ({ message }) => ({
          messageId: message.id,
          fromOwner: message.authorMemberId === target.ownerMemberId,
        })),
      },
      output,
      outcome: "logged",
      createdAt: new Date(nowMs),
    },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer.log_id": row.id });

  return { id: row.id, output };
});

export const acceptedMessageIds = (output: RunSteerPassOutput) =>
  Array.filterMap(output.verdicts, ({ messageId, accepted }) =>
    Option.liftPredicate(messageId, () => accepted),
  );

export interface SettleRunSteerLogOptions {
  readonly id: string;
  readonly forwarded: boolean;
}

export const settleRunSteerLog = Effect.fn("circleChat.runSteer.settle")(function* ({
  id,
  forwarded,
}: SettleRunSteerLogOptions) {
  const db = yield* PrismaService;

  yield* db.circleTaskLog
    .updateMany({ where: { id, outcome: "logged" }, data: { outcome: "applied" } })
    .pipe(Effect.when(() => forwarded));
});
