import { m } from "@reintersect/copy/messages";
import { Match, Predicate } from "effect";

export const rpcFailureOf = (error: unknown) =>
  Predicate.isTagged(error, "EffectQueryFailure") && Predicate.hasProperty(error, "failure")
    ? error.failure
    : undefined;

const rpcFailureTag = (error: unknown) => {
  const failure = rpcFailureOf(error);

  return Predicate.hasProperty(failure, "_tag") && Predicate.isString(failure._tag)
    ? failure._tag
    : undefined;
};

export const decideFailureLine = (error: unknown) =>
  Match.value(rpcFailureTag(error)).pipe(
    Match.when("AgentToolApprovalNotApproverError", () => m.agent_approvals_approver_only()),
    Match.when("AgentToolApprovalNotFoundError", () => m.agent_approvals_no_longer_waiting()),
    Match.orElse(() => m.agent_approvals_decide_failed()),
  );

export const answerFailureLine = (error: unknown) =>
  Match.value(rpcFailureTag(error)).pipe(
    Match.when("AgentToolInputNotRequesterError", () => m.agent_approvals_input_requester_only()),
    Match.when("AgentToolInputNotFoundError", () => m.agent_approvals_no_longer_waiting()),
    Match.orElse(() => m.agent_approvals_decide_failed()),
  );
