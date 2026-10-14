import type { ChatMessage, People, SettledOutput } from "@reintersect/chat-structuring/contract";
import type { AgreedCandidate } from "@reintersect/chat-structuring/status";
import type { AgreedJevCheck } from "#circleChat/agreed/types";
import { Effect, Option } from "effect";
import { askJevAboutAgreement } from "#circleChat/agreed/jev";
import {
  AGREED_JEV_QUESTIONS_VERSION,
  AGREED_JEV_THRESHOLDS,
  agreedJevModel,
} from "#circleChat/agreed/questions";
import { agreedJevState } from "#circleChat/agreed/state";

export interface CheckAgreementOptions {
  readonly candidate: AgreedCandidate;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
  readonly teamId: string;
}

export const checkAgreementWithJev = Effect.fn("circleChat.agreed.check")(function* ({
  candidate,
  messages,
  people,
  teamId,
}: CheckAgreementOptions) {
  const model = yield* agreedJevModel;

  const unanswered = {
    questionsVersion: AGREED_JEV_QUESTIONS_VERSION,
    model,
    proposalId: candidate.proposalId,
    thresholds: AGREED_JEV_THRESHOLDS,
    answers: null,
    reason: null,
    inputTokens: null,
    latencyMs: null,
  };

  return yield* askJevAboutAgreement({
    state: agreedJevState({ candidate, messages, people }),
    model,
    thresholds: AGREED_JEV_THRESHOLDS,
  }).pipe(
    Effect.map(
      (answered): AgreedJevCheck => ({
        ...unanswered,
        outcome: answered.accepted ? "accepted" : "rejected",
        model: answered.model,
        answers: answered.answers,
        inputTokens: answered.inputTokens,
        latencyMs: answered.latencyMs,
      }),
    ),
    Effect.catchTag("AgreedJevError", ({ outcome, reason }) =>
      Effect.logWarning("Jev couldn't check an agreement, so this refresh records none", {
        teamId,
        outcome,
        reason,
      }).pipe(Effect.as<AgreedJevCheck>({ ...unanswered, outcome, reason })),
    ),
  );
});

export interface SecondKeyGateOptions<A> {
  readonly agreement: Option.Option<A>;
  readonly verdict: Option.Option<SettledOutput>;
  readonly passed: Option.Option<boolean>;
}

export const gateOnSecondKey = <A>({ agreement, verdict, passed }: SecondKeyGateOptions<A>) => {
  const held = Option.isSome(agreement) && !Option.contains(passed, true);

  return {
    agreement: Option.filter(agreement, () => !held),
    verdict: Option.filter(verdict, () => !held),
  };
};
