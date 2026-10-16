import { Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { searchToolsPart } from "#agentFixtures/index";
import {
  GetConnectorToolSchemasOutput,
  SearchConnectorToolsOutput,
  StoredSearchConnectorToolsOutput,
} from "#agentTranscript/connectorSearch";

const NEW_OUTPUT: SearchConnectorToolsOutput = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: "list my open linear issues",
        primary_tool_slugs: ["LINEAR_LIST_LINEAR_ISSUES"],
        related_tool_slugs: ["LINEAR_GET_LINEAR_ISSUE"],
        toolkits: ["linear"],
      },
    ],
    tool_schemas: {
      LINEAR_LIST_LINEAR_ISSUES: {
        tool_slug: "LINEAR_LIST_LINEAR_ISSUES",
        toolkit: "linear",
        source: "composio",
        description: "List issues.",
        input_schema: { type: "object", properties: {} },
      },
      LINEAR_GET_LINEAR_ISSUE: {
        tool_slug: "LINEAR_GET_LINEAR_ISSUE",
        toolkit: "linear",
        source: "composio",
        description: "Get one issue.",
      },
    },
    toolkit_connection_statuses: [
      {
        toolkit: "linear",
        source: "composio",
        has_active_connection: true,
        auth_type: "user",
        healthy: true,
        status_message: "Connected.",
      },
    ],
    connect_suggestions: [
      { toolkit: "notion", source: "composio", name: "Notion", reason: "Not connected yet." },
    ],
  },
};

const OLD_COMPOSIO_OUTPUT = {
  successful: true,
  error: null,
  logId: "log_1",
  data: {
    success: true,
    error: null,
    results: [
      {
        index: 1,
        use_case: "search issues",
        toolkits: ["linear"],
        primary_tool_slugs: ["LINEAR_SEARCH_ISSUES"],
        related_tool_slugs: [],
        execution_guidance: "Found tools.",
        known_pitfalls: ["[LINEAR_SEARCH_ISSUES] pitfall"],
      },
      { index: 2, use_case: "broken", error: "planner failed" },
    ],
    tool_schemas: {
      LINEAR_SEARCH_ISSUES: {
        tool_slug: "LINEAR_SEARCH_ISSUES",
        toolkit: "LINEAR",
        description: null,
        hasFullSchema: false,
        schemaRef: { tool: "COMPOSIO_GET_TOOL_SCHEMAS", args: { tool_slugs: ["X"] } },
      },
    },
    toolkit_connection_statuses: [
      {
        toolkit: "linear",
        description: "Linear",
        has_active_connection: true,
        status_message: "Connection is active.",
        auth_type: "both",
        account_type: "PRIVATE",
        connection_details: { connected_account_id: "ca_1", status: "ACTIVE" },
      },
    ],
    next_steps_guidance: ["Follow these steps."],
    session: { id: "abcd", generate_id: true, instructions: "Pass it." },
  },
};

const decodeStored = Schema.decodeUnknownEither(StoredSearchConnectorToolsOutput);

describe("SearchConnectorTools outputs", () => {
  it("round-trips the new output through the strict schema", () => {
    const encoded = Schema.encodeSync(SearchConnectorToolsOutput)(NEW_OUTPUT);

    expect(Schema.decodeUnknownSync(SearchConnectorToolsOutput)(encoded)).toStrictEqual(NEW_OUTPUT);
  });

  it("reads the new output with the stored reader", () => {
    const decoded = decodeStored(NEW_OUTPUT);

    expect(Either.isRight(decoded)).toBe(true);
    expect(Either.getOrThrow(decoded).data.connect_suggestions).toHaveLength(1);
  });

  it("reads a stored Composio output and fills what it never carried", () => {
    const decoded = Either.getOrThrow(decodeStored(OLD_COMPOSIO_OUTPUT));

    expect(decoded.data.results[0]?.primary_tool_slugs).toStrictEqual(["LINEAR_SEARCH_ISSUES"]);
    expect(decoded.data.results[1]?.primary_tool_slugs).toStrictEqual([]);
    expect(decoded.data.tool_schemas.LINEAR_SEARCH_ISSUES?.source).toBe("composio");
    expect(decoded.data.toolkit_connection_statuses[0]?.healthy).toBe(true);
    expect(decoded.data.toolkit_connection_statuses[0]?.source).toBe("composio");
    expect(decoded.data.connect_suggestions).toStrictEqual([]);
  });

  it("reads the stored agent fixture part output", () => {
    const part = searchToolsPart({ state: "output-available", subject: "many", ordinal: 1 });

    expect(Either.isRight(decodeStored(part.output))).toBe(true);
  });

  it("keeps the toolkit status list readers already depend on", () => {
    expect(Array.isArray(NEW_OUTPUT.data.toolkit_connection_statuses)).toBe(true);
    expect(JSON.stringify(NEW_OUTPUT)).not.toContain("connected_account_id");
  });
});

describe("GetConnectorToolSchemas output", () => {
  it("carries schemas and did-you-mean suggestions", () => {
    const output = {
      successful: true,
      error: null,
      data: {
        tool_schemas: {
          SENTRY_GET_ORGANIZATION_ISSUE_DETAILS: {
            tool_slug: "SENTRY_GET_ORGANIZATION_ISSUE_DETAILS",
            toolkit: "sentry",
            source: "composio",
            description: "Get issue details.",
            input_schema: { type: "object" },
          },
        },
        not_found: [
          {
            tool_slug: "SENTRY_RETRIEVE_AN_ISSUE_EVENT",
            did_you_mean: ["SENTRY_FETCH_ISSUE_EVENT_BY_ID"],
          },
        ],
      },
    };

    expect(Schema.decodeUnknownSync(GetConnectorToolSchemasOutput)(output)).toStrictEqual(output);
  });
});
