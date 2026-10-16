import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { RunWaitingOptions } from "./runWaiting";
import { runAwaitsAnswer, runWaitsOnMember } from "./runWaiting";

const NOW = 1_000_000;

const LATER = new Date(NOW + 60_000).toISOString();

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

const waits = (options: Partial<RunWaitingOptions>) =>
  runWaitsOnMember({
    message: undefined,
    approvals: [],
    connectedConnectorIds: new Set(),
    nowMs: NOW,
    ...options,
  });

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

it("waits on a pending approval row, single tool or execute item alike", () => {
  expect(waits({ approvals: [{ id: "approval-1", status: "Pending", expiresAt: NOW + 1 }] })).toBe(
    true,
  );
  expect(waits({ approvals: [{ id: "approval-1", status: "Pending", expiresAt: NOW - 1 }] })).toBe(
    false,
  );
  expect(waits({ approvals: [{ id: "approval-1", status: "Approved", expiresAt: NOW + 1 }] })).toBe(
    false,
  );
});

it("waits on an execute item that needs approval, input or a connection", () => {
  const approval = messageWith(executeWith({ status: "approval-requested", approval: APPROVAL }));
  const input = messageWith(executeWith({ status: "input-requested" }));
  const connection = messageWith(
    executeWith({ status: "connection-required", connection: { connectorId: "connector-1" } }),
  );

  expect(waits({ message: approval })).toBe(true);
  expect(
    waits({
      message: approval,
      approvals: [{ id: "approval-1", status: "Denied", expiresAt: NOW + 1 }],
    }),
  ).toBe(false);
  expect(waits({ message: input })).toBe(true);
  expect(waits({ message: connection })).toBe(true);
  expect(waits({ message: connection, connectedConnectorIds: new Set(["connector-1"]) })).toBe(
    false,
  );
});

it("leaves running and settled execute items alone", () => {
  expect(waits({ message: messageWith(executeWith({ status: "running" })) })).toBe(false);
  expect(waits({ message: messageWith(executeWith({ status: "succeeded" })) })).toBe(false);
});

it("still waits on a question or a connection request the run asked for", () => {
  expect(runAwaitsAnswer(messageWith({ type: "tool-multiChoice", state: "input-available" }))).toBe(
    true,
  );
  expect(
    runAwaitsAnswer(messageWith({ type: "tool-createConnection", state: "output-available" })),
  ).toBe(false);
  expect(runAwaitsAnswer(undefined)).toBe(false);
});
