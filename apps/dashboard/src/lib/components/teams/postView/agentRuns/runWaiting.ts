import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConnectorItemView } from "$lib/components/agents/parts/types";
import type { RunWait, RunWaitingApproval } from "./types";
import { Array, Match, Option, pipe } from "effect";
import {
  hasPendingApprovalRow,
  isPendingApprovalRow,
} from "$lib/components/agents/approvals/approvalRequest";
import { connectorItemsOf, needsMember } from "$lib/components/agents/parts/connectorItems";

export interface RunWaitingOptions {
  readonly items: ReadonlyArray<ConnectorItemView>;
  readonly approvals: ReadonlyArray<RunWaitingApproval>;
  readonly connectedConnectorIds: ReadonlySet<string>;
  readonly nowMs: number;
}

const APPROVAL_WAIT: RunWait = { kind: "approval" };

export const memberItemsOf = (message: AgentUIMessage | undefined) =>
  Array.filter(
    Array.flatMap(message?.parts ?? [], (part) =>
      part.type === "tool-ExecuteConnectorTools" ? connectorItemsOf(part) : [],
    ),
    needsMember,
  );

const approvalItemWaits = (item: ConnectorItemView, { approvals, nowMs }: RunWaitingOptions) =>
  Option.match(
    Array.findFirst(approvals, ({ id }) => id === item.approval?.approvalId),
    {
      onNone: () => (item.approval?.expiresAt ?? 0) > nowMs,
      onSome: (approval) => isPendingApprovalRow(approval, nowMs),
    },
  );

const connectionItemWaits = (
  { connection }: ConnectorItemView,
  { connectedConnectorIds }: RunWaitingOptions,
) =>
  connection !== undefined &&
  (connection.requiredScope !== undefined || !connectedConnectorIds.has(connection.connectorId));

const itemWaitsOnMember = (item: ConnectorItemView, options: RunWaitingOptions) =>
  Match.value(item.status).pipe(
    Match.when("input-requested", () => true),
    Match.when("connection-required", () => connectionItemWaits(item, options)),
    Match.when("approval-requested", () => approvalItemWaits(item, options)),
    Match.orElse(() => false),
  );

export const runWaitOf = (options: RunWaitingOptions) =>
  pipe(
    Array.findFirst(options.items, (item) => itemWaitsOnMember(item, options)),
    Option.map((item): RunWait => ({ kind: "item", item })),
    Option.orElse(() =>
      Option.liftPredicate(APPROVAL_WAIT, () =>
        hasPendingApprovalRow(options.approvals, options.nowMs),
      ),
    ),
  );
