import type { ToolApprovalRow, ToolApprovalRowState, ToolApprovalStatus } from "./types";
import {
  ToolApprovalRefusedOutput,
  ToolApprovalRequestedOutput,
} from "@reintersect/background-jobs/ai/approvals";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Schema } from "effect";

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const LONG_ARGUMENT_CHARS = 180;

const LONG_ARGUMENT_LINES = 3;

export const VISIBLE_APPROVAL_ARGUMENTS = 6;

export const approvalRequestOf = Schema.decodeUnknownOption(ToolApprovalRequestedOutput);

export const approvalRefusalOf = Schema.decodeUnknownOption(ToolApprovalRefusedOutput);

interface ApprovalStatusOptions {
  readonly row: ToolApprovalRow | undefined;
  readonly expiresAt: number;
  readonly finalOutput: unknown;
  readonly nowMs: number;
}

const refusalStatus = (output: unknown) =>
  Option.map(
    approvalRefusalOf(output),
    ({ status }): ToolApprovalStatus => (status === "denied" ? "denied" : "expired"),
  );

export const approvalStatusOf = ({ row, expiresAt, finalOutput, nowMs }: ApprovalStatusOptions) =>
  Option.match(Option.fromNullable(row), {
    onNone: () =>
      Option.getOrElse(refusalStatus(finalOutput), (): ToolApprovalStatus => {
        if (finalOutput !== undefined) return "approved";

        return expiresAt <= nowMs ? "expired" : "pending";
      }),
    onSome: ({ status, expiresAt: rowExpiresAt }) =>
      Match.value(status).pipe(
        Match.when("Approved", (): ToolApprovalStatus => "approved"),
        Match.when("Denied", (): ToolApprovalStatus => "denied"),
        Match.when("Expired", (): ToolApprovalStatus => "expired"),
        Match.orElse((): ToolApprovalStatus => (rowExpiresAt <= nowMs ? "expired" : "pending")),
      ),
  });

export const isPendingApprovalRow = ({ status, expiresAt }: ToolApprovalRowState, nowMs: number) =>
  status === "Pending" && expiresAt > nowMs;

export const hasPendingApprovalRow = (rows: ReadonlyArray<ToolApprovalRowState>, nowMs: number) =>
  Array.some(rows, (row) => isPendingApprovalRow(row, nowMs));

export const approvalRemainingLabel = (remainingMs: number) => {
  const remaining = Math.max(0, remainingMs);

  if (remaining >= MINUTE_MS) {
    return m.agent_approvals_expires_in_minutes({ count: Math.ceil(remaining / MINUTE_MS) });
  }

  return m.agent_approvals_expires_in_seconds({ count: Math.ceil(remaining / SECOND_MS) });
};

export const isLongArgumentValue = (value: string) =>
  value.length > LONG_ARGUMENT_CHARS || value.split("\n").length > LONG_ARGUMENT_LINES;
