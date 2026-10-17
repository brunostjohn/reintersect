import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { RunWaitingOptions } from "./runWaiting";
import type { RunWaitingApproval } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { memberItemsOf, runWaitOf } from "./runWaiting";

const NOW = 1_000_000;

const LATER = new Date(NOW + 60_000).toISOString();

const APPROVAL = {
  approvalId: "approval-1",
  expiresAt: LATER,
  summary: {
    appName: "Linear",
    toolTitle: "Create issue",
    summary: "Creates an issue.",
    arguments: [],
    destructive: false,
  },
};

const messageWith = (...parts: ReadonlyArray<Record<string, unknown>>) =>
  ({ id: "message-1", role: "assistant", parts }) as unknown as AgentUIMessage;

const executeWith = (...results: ReadonlyArray<Record<string, unknown>>) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: "call-1",
  state: "output-available",
  preliminary: true,
  input: { tools: results.map(() => ({ tool_slug: "mcp_linear__create_issue", arguments: {} })) },
  output: { data: { results: results.map((result, index) => ({ index, ...result })) } },
});

const row = (overrides: Partial<RunWaitingApproval> = {}): RunWaitingApproval => ({
  id: "approval-1",
  status: "Pending",
  expiresAt: NOW + 1,
  ...overrides,
});

const waitFor = (
  message: AgentUIMessage | undefined,
  options: Partial<Omit<RunWaitingOptions, "items">> = {},
) =>
  runWaitOf({
    items: memberItemsOf(message),
    approvals: [],
    connectedConnectorIds: new Set(),
    nowMs: NOW,
    ...options,
  });

const waits = (...args: Parameters<typeof waitFor>) => Option.isSome(waitFor(...args));

describe("runWaitOf", () => {
  it("waits on a pending approval row, single tool or execute item alike", () => {
    expect(waitFor(undefined, { approvals: [row()] })).toStrictEqual(
      Option.some({ kind: "approval" }),
    );
    expect(waits(undefined, { approvals: [row({ expiresAt: NOW - 1 })] })).toBe(false);
    expect(waits(undefined, { approvals: [row({ status: "Approved" })] })).toBe(false);
  });

  it("waits on an execute item that needs approval, input or a connection", () => {
    const approval = messageWith(executeWith({ status: "approval-requested", approval: APPROVAL }));
    const input = messageWith(executeWith({ status: "input-requested" }));
    const connection = messageWith(
      executeWith({ status: "connection-required", connection: { connectorId: "connector-1" } }),
    );

    expect(waits(approval)).toBe(true);
    expect(waits(approval, { approvals: [row({ status: "Denied" })] })).toBe(false);
    expect(waits(input)).toBe(true);
    expect(waits(connection)).toBe(true);
    expect(waits(connection, { connectedConnectorIds: new Set(["connector-1"]) })).toBe(false);
  });

  it("still waits on a connection that needs more access", () => {
    const moreAccess = messageWith(
      executeWith({
        status: "connection-required",
        connection: { connectorId: "connector-1", requiredScope: "write" },
      }),
    );

    expect(waits(moreAccess, { connectedConnectorIds: new Set(["connector-1"]) })).toBe(true);
  });

  it("names the waiting item ahead of the approval row it belongs to", () => {
    const wait = waitFor(
      messageWith(executeWith({ status: "approval-requested", approval: APPROVAL })),
      { approvals: [row()] },
    );

    expect(Option.map(wait, ({ kind }) => kind)).toStrictEqual(Option.some("item"));
  });

  it("leaves running and settled execute items alone", () => {
    expect(waits(messageWith(executeWith({ status: "running" })))).toBe(false);
    expect(waits(messageWith(executeWith({ status: "succeeded" })))).toBe(false);
    expect(waits(undefined)).toBe(false);
  });
});
