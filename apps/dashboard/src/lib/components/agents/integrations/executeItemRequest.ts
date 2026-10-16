import type { ToolApprovalSummary } from "@reintersect/background-jobs/ai/approvals";
import type { ToolApprovalRow } from "$lib/components/agents/approvals/types";
import type { ConnectorItemView } from "$lib/components/agents/parts/types";
import type { InstalledAppsLookup } from "$lib/components/editor/adapters/types";
import type { IntegrationRequestApp, IntegrationRequestView } from "./types";
import { Array, Match, Option, pipe } from "effect";
import { approvalStatusOf } from "$lib/components/agents/approvals/approvalRequest";

export interface ExecuteItemRequestOptions {
  readonly item: ConnectorItemView;
  readonly rows: ReadonlyArray<ToolApprovalRow>;
  readonly nowMs: number;
  readonly apps: InstalledAppsLookup | undefined;
  readonly connectedConnectorIds: ReadonlySet<string> | undefined;
}

const connectorOf = (apps: InstalledAppsLookup | undefined, connectorId: string | undefined) =>
  Option.flatMap(Option.fromNullable(apps), (installed) => installed.connectorById(connectorId));

const connectorOwnerOf = (
  apps: InstalledAppsLookup | undefined,
  connectorId: string | undefined,
): IntegrationRequestApp | undefined =>
  pipe(
    connectorOf(apps, connectorId),
    Option.flatMapNullable(({ app }) => app),
    Option.map(({ appId, iconAssetId }) => ({ appId, iconAssetId })),
    Option.getOrUndefined,
  );

const summaryAppOf = (apps: InstalledAppsLookup | undefined, summary: ToolApprovalSummary) => {
  const { appId } = summary;

  if (appId === undefined) return connectorOwnerOf(apps, summary.connectorId);

  const installed = Option.getOrUndefined(
    Option.flatMap(Option.fromNullable(apps), (found) => found.byAppId(appId)),
  );

  return { appId, iconAssetId: installed?.iconAssetId ?? null };
};

const emptyRequest = ({ nowMs }: ExecuteItemRequestOptions): IntegrationRequestView => ({
  nowMs,
  row: undefined,
  approvalRequest: undefined,
  approval: undefined,
  approvalApp: undefined,
  inputRequest: undefined,
  connectorApp: undefined,
});

const approvalRequestView = (options: ExecuteItemRequestOptions) => {
  const { item, rows, nowMs, apps } = options;

  if (item.approval === undefined) return undefined;

  const { approvalId, summary } = item.approval;
  const row = Option.getOrUndefined(Array.findFirst(rows, ({ id }) => id === approvalId));
  const expiresAt = item.approval.expiresAt ?? row?.expiresAt;

  if (expiresAt === undefined) return undefined;

  return {
    ...emptyRequest(options),
    row,
    approvalRequest: { ...summary, status: "approval-requested" as const, approvalId, expiresAt },
    approval: { status: approvalStatusOf({ row, expiresAt, finalOutput: undefined, nowMs }) },
    approvalApp: summaryAppOf(apps, summary),
  };
};

const inputRequestView = (options: ExecuteItemRequestOptions) => {
  const { item, apps } = options;

  if (item.input === undefined) return undefined;

  return {
    ...emptyRequest(options),
    inputRequest: item.input,
    connectorApp: connectorOwnerOf(apps, item.input.connectorId),
  };
};

const connectionRequestView = (options: ExecuteItemRequestOptions) => {
  const { item, apps, connectedConnectorIds } = options;

  if (item.connection === undefined || connectedConnectorIds === undefined) return undefined;

  const { connectorId, requiredScope } = item.connection;

  if (requiredScope === undefined && connectedConnectorIds.has(connectorId)) return undefined;

  return {
    ...emptyRequest(options),
    connection: {
      connectorId,
      requiredScope,
      connectorName: pipe(
        connectorOf(apps, connectorId),
        Option.map(({ name }) => name),
        Option.getOrElse(() => item.connector?.name),
      ),
      app: connectorOwnerOf(apps, connectorId),
    },
  };
};

export const executeItemRequestOf = (
  options: ExecuteItemRequestOptions,
): IntegrationRequestView | undefined =>
  Match.value(options.item.status).pipe(
    Match.when("approval-requested", () => approvalRequestView(options)),
    Match.when("input-requested", () => inputRequestView(options)),
    Match.when("connection-required", () => connectionRequestView(options)),
    Match.orElse(() => undefined),
  );
