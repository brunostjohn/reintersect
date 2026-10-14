import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreedCandidate,
  SettledAsk,
} from "@reintersect/chat-structuring/status";
import type { AgreedJevCheck } from "#circleChat/agreed/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import { citedAgreement } from "@reintersect/chat-structuring/status";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import {
  AGREED_JEV_QUESTIONS,
  AGREED_JEV_QUESTIONS_VERSION,
  AGREED_JEV_THRESHOLDS,
  agreedJevModel,
} from "#circleChat/agreed/questions";
import { checkAgreementWithJev } from "#circleChat/agreed/secondKey";
import { agreedJevState } from "#circleChat/agreed/state";
import { JEV_USD_PER_INPUT_TOKEN } from "#evals/chatImport/memberMatching/score";
import { PaidRunRefusedError } from "#evals/structuring/frontier/estimate";

const JEV_LABEL = "jev agreed";

export const ANSWER_ANCHOR_LABEL = "jev agreed, answer anchor (at most)";

const QUESTIONS_TEXT = JSON.stringify(AGREED_JEV_QUESTIONS);

export const JevAnswersSchema = Schema.Struct({
  agreed: Schema.Number,
  proposal: Schema.Number,
  pushback: Schema.Number,
});

export const JevRecordSchema = Schema.Struct({
  proposalId: Schema.String,
  outcome: Schema.Literal("accepted", "rejected", "unavailable", "failed"),
  answers: Schema.NullOr(JevAnswersSchema),
  reason: Schema.NullOr(Schema.String),
  inputTokens: Schema.NullOr(Schema.Number),
  latencyMs: Schema.NullOr(Schema.Number),
});

export type JevRecord = typeof JevRecordSchema.Type;

export const jevRecordOf = ({
  proposalId,
  outcome,
  answers,
  reason,
  inputTokens,
  latencyMs,
}: AgreedJevCheck): JevRecord => ({
  proposalId,
  outcome,
  answers,
  reason,
  inputTokens,
  latencyMs,
});

export interface JevTarget {
  readonly candidate: AgreedCandidate;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
}

export const askTargetOf = (acted: ReadonlyArray<ActedMessage>, ask: SettledAsk) =>
  ask.trigger === "candidate"
    ? Option.some(ask.candidate)
    : citedAgreement(acted, [
        Array.lastNonEmpty(ask.signals).targetId,
        Array.lastNonEmpty(ask.signals).messageId,
      ]);

export const plannedJevCall = (model: string, target: JevTarget): PlannedCall => ({
  label: JEV_LABEL,
  model,
  reasoning: "none",
  prompt: `${JSON.stringify(agreedJevState(target))}${QUESTIONS_TEXT}`,
  outputTokens: 0,
});

export const jevIdentity = Effect.map(agreedJevModel, (model) => ({
  model,
  questionsVersion: AGREED_JEV_QUESTIONS_VERSION,
  thresholds: AGREED_JEV_THRESHOLDS,
}));

export const requireJev = Effect.gen(function* () {
  const typeSafe = yield* TypeSafe;

  if (!typeSafe.isConfigured) {
    return yield* new PaidRunRefusedError({
      message:
        "Jev is not configured, so every settled and Jev row would fail closed. Set TYPESAFE_API_KEY before a paid run.",
    });
  }
});

export const askJevAbout = (id: string, target: JevTarget) =>
  checkAgreementWithJev({ ...target, teamId: id }).pipe(Effect.map(jevRecordOf));

export const renderJevUsage = (records: ReadonlyArray<JevRecord>) => {
  const answered = Array.filter(records, ({ answers }) => answers !== null);
  const tokens = Array.reduce(records, 0, (sum, { inputTokens }) => sum + (inputTokens ?? 0));
  const failures = Array.filter(records, ({ answers }) => answers === null);

  return `jev: ${records.length} requests, ${answered.length} answered, ${failures.length} failed closed${Option.match(
    Array.head(failures),
    { onNone: () => "", onSome: ({ reason }) => ` (first: ${reason ?? "unknown"})` },
  )}, ${tokens} input tokens, about $${(tokens * JEV_USD_PER_INPUT_TOKEN).toFixed(4)}`;
};
