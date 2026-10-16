import type { ToolApprovalRow } from "$lib/components/agents/approvals/types";
import type { ConnectorItemView, ExecutePartSource } from "$lib/components/agents/parts/types";
import type { InstalledAppsLookup } from "$lib/components/editor/adapters/types";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  STORY_APPROVALS,
  STORY_EXECUTE_CONNECTORS,
  STORY_ITEMS,
  storyExecutePart,
} from "$lib/components/agents/parts/connectorItemFixtures";
import { connectorItemsOf } from "$lib/components/agents/parts/connectorItems";
import { executeItemRequestOf } from "./executeItemRequest";

const NOW_MS = 1_800_000_000_000;

const APPS: InstalledAppsLookup = {
  byAppId: () => Option.none(),
  connectorById: (connectorId) =>
    Array.findFirst(STORY_EXECUTE_CONNECTORS, (connector) => connector.connectorId === connectorId),
};

const itemOf = (item: (typeof STORY_ITEMS)[keyof typeof STORY_ITEMS]) => {
  const [view] = connectorItemsOf(
    storyExecutePart({
      toolCallId: "execute-request",
      preliminary: true,
      items: [item],
    }) as ExecutePartSource,
  );

  if (view === undefined) throw new Error("The fixture has no item");

  return view;
};

const row = (fields: Partial<ToolApprovalRow>): ToolApprovalRow => ({
  id: STORY_APPROVALS.promote,
  toolCallId: "execute-request",
  itemIndex: 0,
  memberId: "member-story",
  status: "Pending",
  expiresAt: NOW_MS + 60_000,
  ...fields,
});

const requestOf = (
  item: ConnectorItemView,
  rows: ReadonlyArray<ToolApprovalRow> = [],
  connectedConnectorIds: ReadonlySet<string> | undefined = new Set(),
) => executeItemRequestOf({ item, rows, nowMs: NOW_MS, apps: APPS, connectedConnectorIds });

describe("executeItemRequestOf", () => {
  it("builds the approval card from the item and matches its row by approval id", () => {
    const pending = row({});
    const other = row({ id: "approval-other", status: "Denied" });
    const request = requestOf(itemOf(STORY_ITEMS.promoteWaiting), [other, pending]);

    expect(request?.row).toBe(pending);
    expect(request?.approval).toEqual({ status: "pending" });
    expect(request?.approvalRequest).toMatchObject({
      status: "approval-requested",
      approvalId: STORY_APPROVALS.promote,
      toolTitle: "Promote to production",
    });
    expect(request?.approvalApp).toEqual({ appId: "app-story", iconAssetId: null });
  });

  it("reports the row's decision for that item only", () => {
    const request = requestOf(itemOf(STORY_ITEMS.promoteWaiting), [row({ status: "Approved" })]);

    expect(request?.approval).toEqual({ status: "approved" });
  });

  it("waits for an expiry from the envelope or the row before drawing the card", () => {
    const item = itemOf(STORY_ITEMS.promoteWaiting);
    const withoutExpiry: ConnectorItemView = {
      ...item,
      approval:
        item.approval === undefined ? undefined : { ...item.approval, expiresAt: undefined },
    };

    expect(requestOf(withoutExpiry)).toBeUndefined();
    expect(requestOf(withoutExpiry, [row({})])?.approvalRequest?.expiresAt).toBe(NOW_MS + 60_000);
  });

  it("hands an input request to the input card with its connector's app", () => {
    const request = requestOf(itemOf(STORY_ITEMS.createPageInput));

    expect(request?.inputRequest?.requestId).toBe("input-notion");
    expect(request?.approvalRequest).toBeUndefined();
    expect(request?.connectorApp).toBeUndefined();
  });

  it("offers a connection only once the member's connections are known and missing", () => {
    const item = itemOf(STORY_ITEMS.createPageNeedsConnection);

    expect(
      executeItemRequestOf({
        item,
        rows: [],
        nowMs: NOW_MS,
        apps: APPS,
        connectedConnectorIds: undefined,
      }),
    ).toBeUndefined();
    expect(requestOf(item, [], new Set(["connector-notion"]))).toBeUndefined();
    expect(requestOf(item)?.connection).toEqual({
      connectorId: "connector-notion",
      connectorName: "Notion",
      requiredScope: undefined,
      app: undefined,
    });
  });

  it("asks for more access even when the member is connected", () => {
    const item = itemOf(STORY_ITEMS.createPageNeedsConnection);
    const scoped: ConnectorItemView = {
      ...item,
      connection: { connectorId: "connector-notion", requiredScope: "pages:write" },
    };

    expect(requestOf(scoped, [], new Set(["connector-notion"]))?.connection?.requiredScope).toBe(
      "pages:write",
    );
  });

  it("draws nothing for an item that needs nobody", () => {
    expect(requestOf(itemOf(STORY_ITEMS.listIssues))).toBeUndefined();
    expect(requestOf(itemOf(STORY_ITEMS.rollbackDenied))).toBeUndefined();
  });
});
