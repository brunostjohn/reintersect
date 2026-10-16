import type { McpSnapshotTool } from "#services/mcp/client/schemas";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  argumentTextOf,
  compactDescription,
  composioDocumentId,
  composioToolDocument,
  firstSentence,
  mcpToolDocuments,
} from "./catalogDocuments";
import { catalogTool } from "./catalogTesting";

const snapshotTool = (
  name: string,
  annotations: McpSnapshotTool["annotations"],
  approval: McpSnapshotTool["approval"] = "default",
): McpSnapshotTool => ({
  name,
  title: `${name} title`,
  description: `Does ${name}.`,
  inputSchema: { type: "object", properties: { query: { type: "string" } }, $schema: "x" },
  annotations,
  consented: { readOnly: annotations.readOnlyHint === true, destructive: false },
  approval,
});

describe("composioToolDocument", () => {
  it("maps tags, the pinned version, argument names and a compact description", () => {
    const document = composioToolDocument(
      catalogTool({
        slug: "LINEAR_LIST_LINEAR_ISSUES",
        toolkit: "LINEAR",
        description: `List issues.\n\n   ${"Very long detail. ".repeat(80)}`,
        tags: ["important", "readOnlyHint", "openWorldHint"],
        version: "20260924_00",
        properties: ["team_id", "first"],
      }),
    );

    expect(document).toMatchObject({
      id: "composio-LINEAR_LIST_LINEAR_ISSUES",
      slug: "LINEAR_LIST_LINEAR_ISSUES",
      source: "composio",
      toolkit: "linear",
      readOnly: true,
      destructive: false,
      deprecated: false,
      version: "20260924_00",
      noAuth: false,
      organizationId: null,
      connectorId: null,
      requiresApproval: false,
      argumentNames: ["team_id", "first"],
    });
    expect(document.description.length).toBeLessThanOrEqual(600);
    expect(document.description.startsWith("List issues. Very long detail.")).toBe(true);
    expect(JSON.parse(document.inputSchemaJson)).toMatchObject({ required: ["team_id"] });
  });

  it("marks destructive writes and deprecated tools, and names the web search toolkit", () => {
    const destructive = composioToolDocument(
      catalogTool({
        slug: "GITHUB_DELETE_A_REPOSITORY",
        toolkit: "github",
        tags: ["destructiveHint"],
      }),
    );
    const deprecated = composioToolDocument(
      catalogTool({
        slug: "COMPOSIO_SEARCH_OLD",
        toolkit: "composio_search",
        deprecated: true,
        noAuth: true,
      }),
    );

    expect(destructive).toMatchObject({ readOnly: false, destructive: true });
    expect(deprecated).toMatchObject({ deprecated: true, noAuth: true, toolkitName: "Web search" });
  });

  it("keeps document ids inside the Meilisearch alphabet", () => {
    expect(composioDocumentId("WEIRD.SLUG/WITH SPACES")).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(composioDocumentId("WEIRD.SLUG/WITH SPACES")).not.toBe(
      composioDocumentId("WEIRD_SLUG_WITH_SPACES"),
    );
  });
});

describe("mcpToolDocuments", () => {
  it("keys MCP tools by the agent tool key and keeps today's approval policy", () => {
    const documents = mcpToolDocuments({
      id: "connector1",
      organizationId: "org1",
      slug: "linear",
      name: "Linear",
      allowlist: ["list_issues", "create_issue"],
      tools: [
        snapshotTool("list_issues", { readOnlyHint: true, openWorldHint: false }),
        snapshotTool("create_issue", { readOnlyHint: false }),
      ],
    });

    expect(
      Array.map(documents, ({ slug, requiresApproval, readOnly }) => [
        slug,
        requiresApproval,
        readOnly,
      ]),
    ).toEqual([
      ["mcp_linear__list_issues", false, true],
      ["mcp_linear__create_issue", true, false],
    ]);
    expect(documents[0]).toMatchObject({
      id: "mcp-connector1-mcp_linear__list_issues",
      source: "mcp",
      toolkit: "linear",
      toolkitName: "Linear",
      organizationId: "org1",
      connectorId: "connector1",
      name: "list_issues title",
      tags: ["readOnlyHint"],
      argumentNames: ["query"],
      argumentText: "query",
    });
    expect(JSON.parse(documents[0]?.inputSchemaJson ?? "{}")).not.toHaveProperty("$schema");
  });
});

describe("argumentTextOf", () => {
  it("lists each argument with its compact description for the embedding", () => {
    expect(
      argumentTextOf({
        type: "object",
        properties: {
          query: {
            type: "object",
            description: `Query object for analysis. Supported kinds include HogQLQuery. ${"More detail. ".repeat(20)}`,
          },
          project_id: { type: "string", description: "  Project ID.  " },
          refresh: { type: "string" },
        },
      }),
    ).toBe(
      "query: Query object for analysis. Supported kinds include HogQLQuery. More detail. More detail. More detail. More detail. More detail. More detail. More detail.; project_id: Project ID.; refresh",
    );
  });

  it("caps the text and is empty without properties", () => {
    const many = Object.fromEntries(
      Array.map(Array.range(1, 40), (index) => [
        `argument_${index}`,
        { description: `The ${index} argument.` },
      ]),
    );

    expect(argumentTextOf({ type: "object", properties: many }).length).toBeLessThanOrEqual(600);
    expect(argumentTextOf({ type: "object" })).toBe("");
  });
});

describe("descriptions", () => {
  it("cuts at a sentence or a word and marks the cut", () => {
    expect(compactDescription("Short.", 50)).toBe("Short.");
    expect(compactDescription("One two three four five six seven", 15)).toBe("One two three…");
    expect(firstSentence("List the issues. Then much more detail follows here.", 100)).toBe(
      "List the issues.",
    );
  });
});
