import { Option } from "effect";
import { toolSearchViewOf } from "./connectorSearch";

it("reads use cases, found toolkits, connect suggestions and unhealthy connections", () => {
  const view = toolSearchViewOf({
    successful: true,
    error: null,
    data: {
      results: [
        {
          index: 0,
          use_case: "list my open issues",
          primary_tool_slugs: ["LINEAR_LIST_ISSUES"],
          related_tool_slugs: [],
          toolkits: ["linear", "linear"],
        },
        {
          index: 1,
          use_case: "book a room",
          primary_tool_slugs: [],
          related_tool_slugs: [],
          toolkits: [],
        },
      ],
      tool_schemas: {},
      toolkit_connection_statuses: [
        { toolkit: "linear", has_active_connection: true, healthy: true, status_message: "" },
        {
          toolkit: "gmail",
          source: "composio",
          has_active_connection: true,
          auth_type: "workspace",
          healthy: false,
          status_message: "Ask the member to reconnect.",
        },
      ],
      connect_suggestions: [
        { toolkit: "notion", source: "composio", name: "Notion", reason: "Call createConnection." },
      ],
    },
  });

  expect(view).toEqual(
    Option.some({
      queries: [
        { index: 0, useCase: "list my open issues", toolkits: ["linear"] },
        { index: 1, useCase: "book a room", toolkits: [] },
      ],
      targets: [
        {
          kind: "suggestion",
          toolkit: "notion",
          source: "composio",
          name: "Notion",
          authType: undefined,
        },
        {
          kind: "unhealthy",
          toolkit: "gmail",
          source: "composio",
          name: undefined,
          authType: "workspace",
        },
      ],
    }),
  );
});

it("leaves old Composio search outputs to the existing renderer", () => {
  expect(
    Option.isNone(
      toolSearchViewOf({
        successful: true,
        data: {
          results: [{ index: 0, use_case: "send an email", toolkits: ["gmail"] }],
          toolkit_connection_statuses: [{ toolkit: "gmail", has_active_connection: false }],
        },
      }),
    ),
  ).toBe(true);
});
