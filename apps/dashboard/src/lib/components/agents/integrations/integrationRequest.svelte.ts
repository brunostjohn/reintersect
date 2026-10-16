import type { PendingApprovalActivity } from "./integrationActivity";
import type { IntegrationToolPart } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import {
  approvalRequestOf,
  approvalStatusOf,
  useApprovalClock,
} from "$lib/components/agents/approvals";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { integrationToolTitle } from "./integrationActivity";
import { inputRequestOf, integrationToolKindOf, settledOutputOf } from "./integrationToolParts";

const SINGLE_TOOL_ITEM_INDEX = 0;

interface IntegrationRequestSources {
  readonly conversationId: () => string;
  readonly toolCallId: () => string;
  readonly part: () => IntegrationToolPart;
}

export const useIntegrationRequest = ({
  conversationId,
  toolCallId,
  part,
}: IntegrationRequestSources) => {
  const apps = useIntegrationInstalledApps();
  const approvals = useZeroQuery(() =>
    queries.agentToolApprovals.forConversation({ conversationId: conversationId() }),
  );

  const kind = $derived(Option.getOrUndefined(integrationToolKindOf(part().type)));
  const row = $derived(
    Option.getOrUndefined(
      Array.findFirst(
        approvals.current ?? [],
        (candidate) =>
          candidate.toolCallId === toolCallId() && candidate.itemIndex === SINGLE_TOOL_ITEM_INDEX,
      ),
    ),
  );
  const approvalRequest = $derived(
    part().preliminary === true
      ? Option.getOrUndefined(approvalRequestOf(part().output))
      : undefined,
  );
  const inputRequest = $derived(Option.getOrUndefined(inputRequestOf(part())));
  const clock = useApprovalClock(
    () =>
      row?.status === "Pending" ||
      (row === undefined && approvalRequest !== undefined) ||
      inputRequest !== undefined,
  );

  const approval = $derived.by((): PendingApprovalActivity | undefined => {
    if (kind === undefined) return undefined;
    if (approvalRequest !== undefined) {
      return {
        status: approvalStatusOf({
          row,
          expiresAt: approvalRequest.expiresAt,
          finalOutput: undefined,
          nowMs: clock.nowMs,
        }),
        toolTitle: approvalRequest.toolTitle,
      };
    }
    if (row === undefined) return undefined;

    const settledOutput = settledOutputOf(part());
    const status = approvalStatusOf({
      row,
      expiresAt: row.expiresAt,
      finalOutput: settledOutput,
      nowMs: clock.nowMs,
    });

    if (status === "approved") return undefined;
    if (status === "pending" && settledOutput !== undefined) return undefined;

    return { status, toolTitle: integrationToolTitle(kind) };
  });

  const ownerOf = (connectorId: string | undefined) =>
    pipe(
      Option.fromNullable(apps),
      Option.flatMap((installed) => installed.connectorById(connectorId)),
      Option.flatMapNullable(({ app }) => app),
      Option.map(({ appId, iconAssetId }) => ({ appId, iconAssetId })),
      Option.getOrUndefined,
    );

  const approvalApp = $derived.by(() => {
    if (approvalRequest === undefined) return undefined;
    if (approvalRequest.appId === undefined) return ownerOf(approvalRequest.connectorId);

    const { appId } = approvalRequest;
    const found = pipe(
      Option.fromNullable(apps),
      Option.flatMap((installed) => installed.byAppId(appId)),
      Option.getOrUndefined,
    );

    return { appId, iconAssetId: found?.iconAssetId ?? null };
  });
  const connectorApp = $derived(
    inputRequest === undefined ? undefined : ownerOf(inputRequest.connectorId),
  );

  return {
    apps,
    get row() {
      return row;
    },
    get approvalRequest() {
      return approvalRequest;
    },
    get inputRequest() {
      return inputRequest;
    },
    get approval() {
      return approval;
    },
    get approvalApp() {
      return approvalApp;
    },
    get connectorApp() {
      return connectorApp;
    },
    get nowMs() {
      return clock.nowMs;
    },
    get awaitingRow() {
      return row?.status === "Pending";
    },
  };
};

export type IntegrationRequest = ReturnType<typeof useIntegrationRequest>;
