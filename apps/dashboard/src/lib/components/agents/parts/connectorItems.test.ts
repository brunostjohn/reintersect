import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ExecutePartSource } from "./types";
import { projectItemPreview } from "@reintersect/database/agentTranscript";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  STORY_APPROVALS,
  STORY_FULL_OUTPUT_ID,
  STORY_ITEMS,
  storyExecutePart,
} from "./connectorItemFixtures";
import { connectorItemsOf, connectorToolTitle, needsMember } from "./connectorItems";
import { reducedDetailPart, STORED_OUTPUT_PARTS } from "./storedOutputFixtures";

const { nativeConnector } = STORED_OUTPUT_PARTS;

const previewOf = (part: unknown) =>
  projectItemPreview({
    partIndex: 1,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part: part as TranscriptPart,
  }) as unknown as ExecutePartSource;

const statusesOf = (part: unknown) =>
  Array.map(connectorItemsOf(part as ExecutePartSource), ({ status }) => status);

const withState = (state: string) => ({ ...nativeConnector, state, output: undefined });

describe("an old stored execute part", () => {
  it("gives every called tool its own item, in input order", () => {
    const items = connectorItemsOf(nativeConnector as ExecutePartSource);

    expect(
      Array.map(items, ({ index, toolSlug, source }) => ({ index, toolSlug, source })),
    ).toEqual([
      { index: 0, toolSlug: "COMPOSIO_SEARCH_WEB", source: "composio" },
      { index: 1, toolSlug: "LINEAR_LIST_ISSUES", source: "composio" },
      { index: 2, toolSlug: "GMAIL_SEND_EMAIL", source: "composio" },
    ]);
  });

  it("reads each item's outcome from its response and error", () => {
    expect(statusesOf(nativeConnector)).toEqual(["succeeded", "succeeded", "failed"]);
    expect(connectorItemsOf(nativeConnector as ExecutePartSource)[2]?.error).toBe(
      "401 Unauthorized: reconnect Gmail to send email.",
    );
  });

  it("reads the same outcomes from the reduced detail the writer stores", () => {
    expect(statusesOf(reducedDetailPart(nativeConnector))).toEqual(statusesOf(nativeConnector));
  });

  it("falls back to the part state when the preview keeps only the indexes", () => {
    expect(statusesOf(previewOf(nativeConnector))).toEqual(["succeeded", "succeeded", "succeeded"]);
  });

  it("follows the part state while it runs and when it fails or is declined", () => {
    expect(statusesOf(withState("input-streaming"))).toEqual([]);
    expect(statusesOf(withState("input-available"))).toEqual(["running", "running", "running"]);
    expect(statusesOf(withState("output-error"))).toEqual(["failed", "failed", "failed"]);
    expect(statusesOf(withState("output-denied"))).toEqual(["denied", "denied", "denied"]);
  });

  it("carries none of the new per-item fields", () => {
    expect(
      Array.every(
        connectorItemsOf(nativeConnector as ExecutePartSource),
        (item) =>
          item.approval === undefined &&
          item.input === undefined &&
          item.connection === undefined &&
          item.truncated === undefined &&
          item.connector === undefined,
      ),
    ).toBe(true);
  });
});

describe("a new execute envelope", () => {
  it("takes each item's status from the envelope", () => {
    const part = storyExecutePart({
      toolCallId: "execute-new",
      items: [
        STORY_ITEMS.listIssues,
        STORY_ITEMS.sendEmail,
        STORY_ITEMS.listIssuesTimedOut,
        STORY_ITEMS.rollbackDenied,
        STORY_ITEMS.promoteExpired,
      ],
    });

    expect(statusesOf(part)).toEqual(["succeeded", "failed", "timed-out", "denied", "expired"]);
  });

  it("names the MCP connector and source of each item", () => {
    const [composio, mcp] = connectorItemsOf(
      storyExecutePart({
        toolCallId: "execute-mixed",
        items: [STORY_ITEMS.listIssues, STORY_ITEMS.searchPages],
      }) as ExecutePartSource,
    );

    expect(composio).toMatchObject({ source: "composio", toolkit: "linear", connector: undefined });
    expect(mcp).toMatchObject({
      source: "mcp",
      toolkit: "notion",
      connector: { id: "connector-notion", name: "Notion" },
    });
  });

  it("decodes the approval, input, connection and truncation an item carries", () => {
    const [approval, input, connection, truncated] = connectorItemsOf(
      storyExecutePart({
        toolCallId: "execute-requests",
        preliminary: true,
        items: [
          STORY_ITEMS.promoteWaiting,
          STORY_ITEMS.createPageInput,
          STORY_ITEMS.createPageNeedsConnection,
          STORY_ITEMS.listIssuesTruncated,
        ],
      }) as ExecutePartSource,
    );

    expect(approval?.approval?.approvalId).toBe(STORY_APPROVALS.promote);
    expect(approval?.approval?.summary.toolTitle).toBe("Promote to production");
    expect(input?.input).toMatchObject({ status: "input-requested", requestId: "input-notion" });
    expect(connection?.connection).toEqual({
      connectorId: "connector-notion",
      requiredScope: undefined,
    });
    expect(truncated?.truncated).toEqual({
      fullOutputId: STORY_FULL_OUTPUT_ID,
      originalChars: 48_210,
    });
    expect(Array.map([approval, input, connection], (item) => item && needsMember(item))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("queues an item the streamed envelope hasn't reached yet", () => {
    const part = storyExecutePart({
      toolCallId: "execute-partial",
      preliminary: true,
      items: [STORY_ITEMS.listIssuesRunning],
    });
    const twoTools = {
      ...part,
      input: { tools: [...part.input.tools, { tool_slug: "GMAIL_SEND_EMAIL", arguments: {} }] },
    };

    expect(statusesOf(twoTools)).toEqual(["running", "queued"]);
  });

  it("keeps an item whose request payload doesn't decode, without the payload", () => {
    const part = storyExecutePart({
      toolCallId: "execute-bad-approval",
      preliminary: true,
      items: [
        {
          ...STORY_ITEMS.promoteWaiting,
          result: { ...STORY_ITEMS.promoteWaiting.result, approval: { approvalId: 4 } },
        },
      ],
    });
    const [item] = connectorItemsOf(part as ExecutePartSource);

    expect(item?.status).toBe("approval-requested");
    expect(item?.approval).toBeUndefined();
  });

  it("infers an MCP item from its tool key when the envelope leaves the source out", () => {
    const [item] = connectorItemsOf({
      state: "output-available",
      input: { tools: [{ tool_slug: "mcp_notion__search_pages", arguments: {} }] },
      output: { data: { results: [{ index: 0, response: { successful: true } }] } },
    });

    expect(item).toMatchObject({ source: "mcp", toolkit: "notion", status: "succeeded" });
  });
});

describe("connectorToolTitle", () => {
  it("prefers the catalog's tool name, lower-cased for a sentence", () => {
    expect(
      connectorToolTitle({
        toolSlug: "LINEAR_LIST_ISSUES",
        toolkit: "linear",
        toolName: "List issues",
      }),
    ).toBe("list issues");
  });

  it("reads the tool out of an MCP key", () => {
    expect(
      connectorToolTitle({
        toolSlug: "mcp_notion__create_page",
        toolkit: undefined,
        toolName: undefined,
      }),
    ).toBe("create page");
  });

  it("strips the toolkit prefix from a catalog slug", () => {
    expect(
      connectorToolTitle({
        toolSlug: "GOOGLECALENDAR_CREATE_EVENT",
        toolkit: "googlecalendar",
        toolName: undefined,
      }),
    ).toBe("create event");
    expect(
      connectorToolTitle({ toolSlug: "GMAIL_SEND_EMAIL", toolkit: undefined, toolName: undefined }),
    ).toBe("send email");
  });
});
