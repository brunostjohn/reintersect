import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { PromiseGateDecision } from "./gate.ts";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { PROMISE_JEV_QUESTIONS_VERSION } from "./jevQuestions.ts";

export const PROMISE_GATE_TASK = "promise_gate";

export const PROMISE_GATE_PASS = "gate";

export const PROMISE_GATE_PROMPT_NAME = "promise_gate";

export const JEV_USD_PER_INPUT_TOKEN = 0.042 / 1_000_000;

const providerOf = ({ via }: PromiseGateDecision) => (via === "rules" ? "rules" : "typesafe");

const outcomeOf = ({ flagged, via }: PromiseGateDecision) => {
  if (via === "jevFailed") return "failed";

  return flagged ? "applied" : "skipped";
};

const confidenceOf = ({ answers }: PromiseGateDecision) =>
  Option.getOrNull(
    Option.map(answers, ({ commits, changes, done }) => Math.max(commits, changes, done)),
  );

const rowOf = (decision: PromiseGateDecision) => ({
  id: createId(),
  messageId: decision.messageId,
  provider: providerOf(decision),
  model: decision.model,
  input: decision.input,
  output: {
    flagged: decision.flagged,
    via: decision.via,
    ...Option.getOrElse(decision.answers, () => ({})),
  },
  outcome: outcomeOf(decision),
  confidence: confidenceOf(decision),
  fallbackReason: decision.reason,
  latencyMs: decision.latencyMs === null ? null : Math.round(decision.latencyMs),
  costUsd: decision.inputTokens === null ? null : decision.inputTokens * JEV_USD_PER_INPUT_TOKEN,
});

export interface PromiseGateLogScope {
  readonly organizationId: string;
  readonly source: PromiseSource;
  readonly requestKey: string;
  readonly privacy: boolean;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly teamId: string | null;
}

export interface WritePromiseGateLogOptions {
  readonly scope: PromiseGateLogScope;
  readonly decisions: ReadonlyArray<PromiseGateDecision>;
}

export const writePromiseGateLog = Effect.fn("dmExtras.promises.gateLog")(function* ({
  scope,
  decisions,
}: WritePromiseGateLogOptions) {
  const db = yield* PrismaService;

  const rows = Array.filterMap(decisions, (decision) =>
    Option.map(
      Option.liftPredicate(decision, ({ via }) => via !== "structuring"),
      rowOf,
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "DmTaskLog" (
      "id", "organizationId", "task", "source", "pass", "requestKey", "pairMemberAId",
      "pairMemberBId", "teamId", "messageIds", "provider", "model", "promptName",
      "promptVersion", "contractVersion", "privacy", "input", "output", "outcome", "confidence",
      "fallbackReason", "latencyMs", "costUsd", "createdAt"
    )
    SELECT
      entry."id", ${scope.organizationId}, ${PROMISE_GATE_TASK},
      ${scope.source}::"MemberPromiseSource", ${PROMISE_GATE_PASS}, ${scope.requestKey},
      ${scope.pairMemberAId}, ${scope.pairMemberBId}, ${scope.teamId}, ARRAY[entry."messageId"],
      entry."provider", entry."model", ${PROMISE_GATE_PROMPT_NAME},
      ${PROMISE_JEV_QUESTIONS_VERSION}, ${STRUCTURING_CONTRACT_VERSION}, ${scope.privacy},
      entry."input", entry."output", entry."outcome"::"DmTaskLogOutcome", entry."confidence",
      entry."fallbackReason", entry."latencyMs", entry."costUsd", (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS entry(
      "id" text, "messageId" text, "provider" text, "model" text, "input" jsonb, "output" jsonb,
      "outcome" text, "confidence" double precision, "fallbackReason" text, "latencyMs" integer,
      "costUsd" double precision
    )
  `);
});
