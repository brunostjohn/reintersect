import type { McpInputStatus, ToolApprovalRow, ToolApprovalStatus } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option, Predicate } from "effect";

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

interface ApprovalStatusOptions {
  readonly row: ToolApprovalRow | undefined;
  readonly expiresAt: number;
  readonly nowMs: number;
}

export const approvalStatusOf = ({
  row,
  expiresAt: requestExpiresAt,
  nowMs,
}: ApprovalStatusOptions) =>
  Option.match(Option.fromNullable(row), {
    onNone: (): ToolApprovalStatus => (requestExpiresAt <= nowMs ? "expired" : "pending"),
    onSome: ({ status, expiresAt }) =>
      Match.value(status).pipe(
        Match.when("Approved", (): ToolApprovalStatus => "approved"),
        Match.when("Denied", (): ToolApprovalStatus => "denied"),
        Match.when("Expired", (): ToolApprovalStatus => "expired"),
        Match.orElse((): ToolApprovalStatus => (expiresAt <= nowMs ? "expired" : "pending")),
      ),
  });

export const approvalViewerOf = (row: ToolApprovalRow | undefined, memberId: string) => {
  if (row === undefined) return "unknown";

  return row.memberId === memberId ? "approver" : "observer";
};

export const outcomeStatusOf = (status: "Approved" | "Denied" | "Expired") =>
  Match.value(status).pipe(
    Match.when("Approved", (): ToolApprovalStatus => "approved"),
    Match.when("Denied", (): ToolApprovalStatus => "denied"),
    Match.when("Expired", (): ToolApprovalStatus => "expired"),
    Match.exhaustive,
  );

export const inputOutcomeStatusOf = (status: "Answered" | "Declined" | "Expired") =>
  Match.value(status).pipe(
    Match.when("Answered", (): McpInputStatus => "sent"),
    Match.when("Declined", (): McpInputStatus => "skipped"),
    Match.when("Expired", (): McpInputStatus => "expired"),
    Match.exhaustive,
  );

export const remainingLabel = (remainingMs: number) => {
  const remaining = Math.max(0, remainingMs);

  if (remaining >= MINUTE_MS)
    return m.agent_approvals_expires_in_minutes({ count: Math.ceil(remaining / MINUTE_MS) });

  return m.agent_approvals_expires_in_seconds({ count: Math.ceil(remaining / SECOND_MS) });
};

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

export const inputExpiredFailure = (error: unknown) =>
  rpcFailureTag(error) === "AgentToolInputNotFoundError";
