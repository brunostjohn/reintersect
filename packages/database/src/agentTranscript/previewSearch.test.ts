import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { searchToolsPart } from "#agentFixtures/index";
import { connectorToolPayload } from "#agentTranscript/previewConnectors";

const NEW_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: "list my open linear issues",
        primary_tool_slugs: ["LINEAR_LIST_LINEAR_ISSUES"],
        related_tool_slugs: [],
        toolkits: ["linear"],
      },
    ],
    tool_schemas: {
      LINEAR_LIST_LINEAR_ISSUES: {
        tool_slug: "LINEAR_LIST_LINEAR_ISSUES",
        toolkit: "linear",
        source: "composio",
        description: "List issues.",
        input_schema: { type: "object" },
      },
    },
    toolkit_connection_statuses: [
      {
        toolkit: "linear",
        source: "composio",
        has_active_connection: true,
        auth_type: "user",
        healthy: false,
        status_message: "The member's own connection was rejected in the last hour.",
      },
    ],
    connect_suggestions: [
      { toolkit: "notion", source: "composio", name: "Notion", reason: "Notion isn't connected." },
    ],
  },
};

const payloadOf = (output: unknown) =>
  connectorToolPayload({
    type: "tool-SearchConnectorTools",
    state: "output-available",
    input: { queries: [{ use_case: "list my open linear issues" }], session: { id: "abcd" } },
    output,
  });

describe("SearchConnectorTools preview", () => {
  it("keeps the results, statuses and suggestions a search card needs", () => {
    expect(payloadOf(NEW_OUTPUT)).toStrictEqual(
      Option.some({
        input: { queries: [{ use_case: "list my open linear issues" }] },
        output: {
          data: {
            results: [{ index: 0, use_case: "list my open linear issues", toolkits: ["linear"] }],
            connect_suggestions: [{ toolkit: "notion", name: "Notion", source: "composio" }],
            toolkit_connection_statuses: [
              { toolkit: "linear", source: "composio", healthy: false, auth_type: "user" },
            ],
          },
        },
      }),
    );
  });

  it("keeps old search previews exactly as they were", () => {
    const part = searchToolsPart({ state: "output-available", subject: "single", ordinal: 1 });

    expect(payloadOf(part.output)).toStrictEqual(
      Option.some({
        input: { queries: [{ use_case: "list my open linear issues" }] },
        output: {},
      }),
    );
  });
});
