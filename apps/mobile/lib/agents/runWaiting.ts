import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConnectorItem, ToolApprovalRow } from "./types";
import { Array, Option } from "effect";
import { connectorItemsOf } from "./connectorItems";

type RunPart = AgentUIMessage["parts"][number];

export interface RunWaitingOptions {
  readonly message: AgentUIMessage | undefined;
  readonly approvals: ReadonlyArray<Pick<ToolApprovalRow, "id" | "status" | "expiresAt">>;
  readonly connectedConnectorIds: ReadonlySet<string>;
  readonly nowMs: number;
}

const partsOf = (message: AgentUIMessage | undefined) => message?.parts ?? [];

const awaitsClientTool = (part: RunPart) =>
  (part.type === "tool-multiChoice" || part.type === "tool-createConnection") &&
  part.state === "input-available";

const itemWaitsOnMember = (
  item: ConnectorItem,
  { approvals, connectedConnectorIds, nowMs }: RunWaitingOptions,
) => {
  if (item.status === "input-requested") return true;
  if (item.status === "connection-required")
    return (
      item.connection !== undefined &&
      (item.connection.requiredScope !== undefined ||
        !connectedConnectorIds.has(item.connection.connectorId))
    );
  if (item.status !== "approval-requested") return false;

  return Option.match(
    Array.findFirst(approvals, ({ id }) => id === item.approval?.approvalId),
    {
      onNone: () => (item.approval?.expiresAt ?? 0) > nowMs,
      onSome: ({ status, expiresAt }) => status === "Pending" && expiresAt > nowMs,
    },
  );
};

const executeWaitsOnMember = (part: RunPart, options: RunWaitingOptions) =>
  part.type === "tool-ExecuteConnectorTools" &&
  Array.some(connectorItemsOf(part), (item) => itemWaitsOnMember(item, options));

export const runAwaitsAnswer = (message: AgentUIMessage | undefined) =>
  Array.some(partsOf(message), awaitsClientTool);

export const runWaitsOnMember = (options: RunWaitingOptions) =>
  Array.some(
    options.approvals,
    ({ status, expiresAt }) => status === "Pending" && expiresAt > options.nowMs,
  ) || Array.some(partsOf(options.message), (part) => executeWaitsOnMember(part, options));
