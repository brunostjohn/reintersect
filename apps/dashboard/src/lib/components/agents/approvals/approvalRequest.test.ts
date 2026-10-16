import type { ToolApprovalRow } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { decideFailureLine } from "./approvalFailure";
import {
  approvalRemainingLabel,
  approvalRequestOf,
  approvalStatusOf,
  isLongArgumentValue,
} from "./approvalRequest";

const NOW = 1_000_000;

const row = (status: ToolApprovalRow["status"], expiresAt = NOW + 60_000): ToolApprovalRow => ({
  id: "approval-1",
  toolCallId: "call-1",
  itemIndex: 0,
  memberId: "member-1",
  status,
  expiresAt,
});

describe("approvalStatusOf", () => {
  it("follows the synced row once it is decided", () => {
    const statusOf = (status: ToolApprovalRow["status"]) =>
      approvalStatusOf({ row: row(status), expiresAt: NOW, finalOutput: undefined, nowMs: NOW });

    expect(statusOf("Approved")).toBe("approved");
    expect(statusOf("Denied")).toBe("denied");
    expect(statusOf("Expired")).toBe("expired");
  });

  it("treats a pending row past its deadline as expired", () => {
    expect(
      approvalStatusOf({
        row: row("Pending", NOW - 1),
        expiresAt: NOW - 1,
        finalOutput: undefined,
        nowMs: NOW,
      }),
    ).toBe("expired");
    expect(
      approvalStatusOf({ row: row("Pending"), expiresAt: NOW, finalOutput: undefined, nowMs: NOW }),
    ).toBe("pending");
  });

  it("reads the tool's final output while the row has not synced", () => {
    const statusOf = (finalOutput: unknown) =>
      approvalStatusOf({ row: undefined, expiresAt: NOW + 1, finalOutput, nowMs: NOW });

    expect(statusOf({ status: "denied", approvalId: "approval-1", message: "No." })).toBe("denied");
    expect(statusOf({ status: "expired", approvalId: "approval-1", message: "Late." })).toBe(
      "expired",
    );
    expect(statusOf({ status: "completed", blockId: "block-1" })).toBe("approved");
    expect(statusOf(undefined)).toBe("pending");
  });
});

describe("approvalRequestOf", () => {
  it("decodes the preliminary approval part and ignores other outputs", () => {
    const request = approvalRequestOf({
      status: "approval-requested",
      approvalId: "approval-1",
      expiresAt: NOW,
      appName: "Linear",
      toolTitle: "Create issue",
      summary: "Creates an issue in the ENG team.",
      arguments: [{ label: "title", value: "Fix the login bug" }],
      destructive: false,
    });

    expect(Option.map(request, ({ toolTitle }) => toolTitle)).toEqual(Option.some("Create issue"));
    expect(Option.isNone(approvalRequestOf({ status: "completed" }))).toBe(true);
  });
});

describe("approvalRemainingLabel", () => {
  it("counts down in minutes, then in seconds for the last minute", () => {
    expect(approvalRemainingLabel(14 * 60_000 + 1)).toBe("Expires in 15 minutes");
    expect(approvalRemainingLabel(60_000)).toBe("Expires in 1 minute");
    expect(approvalRemainingLabel(42_500)).toBe("Expires in 43 seconds");
    expect(approvalRemainingLabel(-5)).toBe("Expires in 0 seconds");
  });
});

describe("isLongArgumentValue", () => {
  it("collapses values that are long or span several lines", () => {
    expect(isLongArgumentValue("short")).toBe(false);
    expect(isLongArgumentValue("x".repeat(181))).toBe(true);
    expect(isLongArgumentValue("one\ntwo\nthree\nfour")).toBe(true);
  });
});

describe("decideFailureLine", () => {
  const failure = (tag: string) => ({ _tag: "EffectQueryFailure", failure: { _tag: tag } });

  it("explains the approver and missing-request failures and falls back calmly", () => {
    expect(decideFailureLine(failure("AgentToolApprovalNotApproverError"))).toBe(
      "Only the person who started this can approve it.",
    );
    expect(decideFailureLine(failure("AgentToolApprovalNotFoundError"))).toBe(
      "This request isn't waiting for an answer anymore.",
    );
    expect(decideFailureLine(new Error("offline"))).toBe("Couldn't send your answer. Try again.");
  });
});
