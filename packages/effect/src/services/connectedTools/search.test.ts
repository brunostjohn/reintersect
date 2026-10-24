import type { McpSnapshotTool } from "#services/mcp/client/schemas";
import type { ConnectorToolsIndexDocument } from "#types/index";
import type { HealthByToolkit, RunnableScope } from "./catalogTypes";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Record } from "effect";
import { KNOWN_READ_ONLY_TOOL_SLUGS } from "#services/connectedTools/execute/refs";
import { mcpRunnableConnector } from "./catalogAccess";
import { composioDocumentId, composioToolDocument, mcpToolDocuments } from "./catalogDocuments";
import { catalogTool, makeConnectorToolsIndex } from "./catalogTesting";
import { shapeSearchOutput } from "./searchOutput";
import { DEFAULT_SEARCH_TUNING, runnableFilter } from "./searchQuery";
import { rankConnectorTools } from "./searchRank";

const mcpTool = (name: string, readOnly: boolean): McpSnapshotTool => ({
  name,
  description: `Tracker tool to ${name.replaceAll("_", " ")}.`,
  inputSchema: { type: "object", properties: { item: { type: "string" } } },
  annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
  consented: { readOnly, destructive: false },
  approval: "default",
});

const tracker = {
  id: "connector1",
  organizationId: "org1",
  appId: null,
  slug: "tracker",
  name: "Tracker",
  url: "https://tracker.example/mcp",
  era: "Modern" as const,
  discoverResult: Option.none(),
  status: "Active" as const,
  registrationMode: "Cimd" as const,
  allowlist: ["list_items", "archive_items"],
  tools: [mcpTool("list_items", true), mcpTool("archive_items", false)],
  toolSnapshotAt: Option.none(),
  updatedAt: new Date(0),
};

const composio = (slug: string, toolkit: string, description: string, noAuth = false) =>
  composioToolDocument(
    catalogTool({
      slug,
      toolkit,
      name: description,
      description,
      noAuth,
      properties: ["query", "limit"],
    }),
  );

const readingComposio = (slug: string, toolkit: string, description: string, noAuth = false) =>
  composioToolDocument(
    catalogTool({
      slug,
      toolkit,
      name: description,
      description,
      noAuth,
      tags: ["readOnlyHint"],
      properties: ["query", "limit"],
    }),
  );

const DOCUMENTS = [
  composio(
    "COMPOSIO_SEARCH_WEB",
    "composio_search",
    "Search the web for current information",
    true,
  ),
  composio(
    "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
    "composio_search",
    "Fetch the contents of a page URL",
    true,
  ),
  composio("COMPOSIO_SEARCH_NEWS", "composio_search", "Search recent news articles", true),
  composio("SLACK_SEARCH_MESSAGES", "slack", "Search Slack messages in channels"),
  composio("NOTION_CREATE_NOTION_PAGE", "notion", "Create a Notion page"),
  composio(
    "LINEAR_ISSUE_OVERVIEW",
    "linear",
    "Linear issue work overview. Filter with LINEAR_RUN_GRAPHQL, or read chat with SLACK_SEARCH_MESSAGES.",
  ),
  composio("LINEAR_RUN_GRAPHQL", "linear", "Run a raw GraphQL request"),
  ...Array.map(Array.range(1, 12), (number) =>
    composio(`LINEAR_ISSUE_TOOL_${number}`, "linear", `Linear issue work number ${number}`),
  ),
  ...mcpToolDocuments(tracker),
];

const READ_ONLY_DOCUMENTS = [
  composio(
    "COMPOSIO_SEARCH_WEB",
    "composio_search",
    "Search the web for current information",
    true,
  ),
  composio(
    "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
    "composio_search",
    "Fetch the contents of a page URL",
    true,
  ),
  composio(
    "COMPOSIO_SEARCH_TRENDS",
    "composio_search",
    "Search web trends and page rankings",
    true,
  ),
  readingComposio("LINEAR_LIST_ISSUES", "linear", "List Linear issues for a team"),
  readingComposio("LINEAR_GET_ISSUE", "linear", "Get one Linear issue by id"),
  composio("LINEAR_CREATE_ISSUE", "linear", "Create a Linear issue for a team"),
  composio("LINEAR_DELETE_ISSUE", "linear", "Delete a Linear issue by id"),
  ...mcpToolDocuments(tracker),
];

const scopeWith = (overrides: Partial<RunnableScope> = {}): RunnableScope => ({
  mode: "attended",
  composio: new Map([
    [
      "linear",
      {
        toolkit: "linear",
        authType: "user" as const,
        personalAccountId: Option.some("ca_secret_account"),
        workspaceAccountId: Option.none(),
      },
    ],
  ]),
  mcp: [mcpRunnableConnector({ connector: tracker, connected: true })],
  ...overrides,
});

interface SearchOptions {
  readonly useCase: string;
  readonly scope?: RunnableScope;
  readonly toolkits?: ReadonlyArray<string>;
  readonly health?: HealthByToolkit;
  readonly documents?: ReadonlyArray<ConnectorToolsIndexDocument>;
}

const search = ({
  useCase,
  scope = scopeWith(),
  toolkits = [],
  health = new Map(),
  documents = DOCUMENTS,
}: SearchOptions) =>
  Effect.gen(function* () {
    const index = yield* makeConnectorToolsIndex(documents);

    const ranked = yield* rankConnectorTools({
      scope,
      queries: [{ use_case: useCase }],
      toolkits,
    }).pipe(Effect.provide(index.layer));

    return shapeSearchOutput({ ranked, scope, health, tuning: DEFAULT_SEARCH_TUNING });
  });

const firstResult = (output: Effect.Effect.Success<ReturnType<typeof search>>) =>
  Option.getOrThrow(Array.head(output.data.results));

describe("SearchConnectorTools ranking", () => {
  it.effect("never returns an unconnected app and suggests connecting it instead", () =>
    Effect.gen(function* () {
      const output = yield* search({ useCase: "search slack messages about the launch" });
      const result = firstResult(output);

      expect([...result.primary_tool_slugs, ...result.related_tool_slugs]).not.toContain(
        "SLACK_SEARCH_MESSAGES",
      );
      expect(output.data.connect_suggestions).toEqual([
        {
          toolkit: "slack",
          source: "composio",
          name: "slack",
          reason:
            'slack isn\'t connected. Call createConnection with toolkitSlug "slack" to ask the member to connect it.',
        },
      ]);
    }),
  );

  it.effect("drops a toolkit's tools once its connection is gone", () =>
    Effect.gen(function* () {
      const output = yield* search({
        useCase: "linear issue work",
        scope: scopeWith({ composio: new Map() }),
      });
      const result = firstResult(output);

      expect(Array.some(result.primary_tool_slugs, (slug) => slug.startsWith("LINEAR_"))).toBe(
        false,
      );
      expect(
        Array.map(output.data.toolkit_connection_statuses, ({ toolkit }) => toolkit),
      ).not.toContain("linear");
    }),
  );

  it.effect("pins web search first for a web query that names an app", () =>
    Effect.gen(function* () {
      const output = yield* search({
        useCase: "web search for current information about Linear pricing",
      });

      expect(Array.take(firstResult(output).primary_tool_slugs, 2)).toEqual([
        "COMPOSIO_SEARCH_WEB",
        "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
      ]);
    }),
  );

  it.effect("pins the fetch tool first for a fetch-a-page query", () =>
    Effect.gen(function* () {
      const output = yield* search({ useCase: "fetch and read the content of a web page URL" });

      expect(Array.head(firstResult(output).primary_tool_slugs)).toEqual(
        Option.some("COMPOSIO_SEARCH_FETCH_URL_CONTENT"),
      );
    }),
  );

  it.effect("ranks the other web tools next when the query asks for the web", () =>
    Effect.gen(function* () {
      const output = yield* search({ useCase: "web search for linear issue work number" });

      expect(Array.take(firstResult(output).primary_tool_slugs, 3)).toEqual([
        "COMPOSIO_SEARCH_WEB",
        "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
        "COMPOSIO_SEARCH_NEWS",
      ]);
    }),
  );

  it.effect("relates the runnable tools a top result points at", () =>
    Effect.gen(function* () {
      const result = firstResult(yield* search({ useCase: "linear issue work" }));

      expect(Array.head(result.primary_tool_slugs)).toEqual(Option.some("LINEAR_ISSUE_OVERVIEW"));
      expect(Array.head(result.related_tool_slugs)).toEqual(Option.some("LINEAR_RUN_GRAPHQL"));
      expect([...result.primary_tool_slugs, ...result.related_tool_slugs]).not.toContain(
        "SLACK_SEARCH_MESSAGES",
      );
    }),
  );

  it.effect("caps primary and related results and inlines only the top schemas", () =>
    Effect.gen(function* () {
      const output = yield* search({ useCase: "linear issue work" });
      const result = firstResult(output);
      const inline = Record.keys(
        Record.filter(output.data.tool_schemas, (entry) => entry.input_schema !== undefined),
      );

      expect(result.primary_tool_slugs).toHaveLength(5);
      expect(result.related_tool_slugs).toHaveLength(4);
      expect(inline).toEqual(Array.take(result.primary_tool_slugs, 2));
      expect(Record.size(output.data.tool_schemas)).toBe(9);
    }),
  );

  it.effect("hides tools that need approval in unattended runs", () =>
    Effect.gen(function* () {
      const attended = yield* search({ useCase: "tracker items" });
      const unattended = yield* search({
        useCase: "tracker items",
        scope: scopeWith({ mode: "unattended" }),
      });
      const slugsOf = (output: typeof attended) => {
        const result = firstResult(output);

        return [...result.primary_tool_slugs, ...result.related_tool_slugs];
      };

      expect(slugsOf(attended)).toContain("mcp_tracker__archive_items");
      expect(slugsOf(unattended)).not.toContain("mcp_tracker__archive_items");
      expect(slugsOf(unattended)).toContain("mcp_tracker__list_items");
    }),
  );

  it.effect("scopes the search to the requested toolkits without web pins", () =>
    Effect.gen(function* () {
      const output = yield* search({
        useCase: "web search for linear issue work",
        toolkits: ["linear"],
      });

      expect(
        Array.every(firstResult(output).primary_tool_slugs, (slug) => slug.startsWith("LINEAR_")),
      ).toBe(true);
    }),
  );

  it.effect("never leaks account ids or tools the agent does not have", () =>
    Effect.gen(function* () {
      const serialized = JSON.stringify(yield* search({ useCase: "linear issue work" }));

      expect(serialized).not.toContain("ca_secret_account");
      expect(serialized).not.toContain("connected_account");
      expect(serialized).not.toContain("COMPOSIO_MANAGE_CONNECTIONS");
      expect(serialized).not.toContain("COMPOSIO_GET_TOOL_SCHEMAS");
      expect(serialized).not.toMatch(/workbench/i);
    }),
  );

  it.effect("flags a connection that failed auth and asks for a reconnect", () =>
    Effect.gen(function* () {
      const output = yield* search({
        useCase: "linear issue work",
        health: new Map([["linear", { user: false, workspace: true }]]),
      });
      const linear = Array.findFirst(
        output.data.toolkit_connection_statuses,
        ({ toolkit }) => toolkit === "linear",
      );

      expect(Option.map(linear, ({ healthy, auth_type }) => [healthy, auth_type])).toEqual(
        Option.some([false, "user"]),
      );
      expect(
        Option.map(linear, ({ status_message }) => status_message.includes("reconnect")),
      ).toEqual(Option.some(true));
    }),
  );
});

describe("SearchConnectorTools in a read-only scope", () => {
  const slugsOf = (output: Effect.Effect.Success<ReturnType<typeof search>>) =>
    Array.flatMap(output.data.results, ({ primary_tool_slugs, related_tool_slugs }) => [
      ...primary_tool_slugs,
      ...related_tool_slugs,
    ]);

  const readOnlySearch = (useCase: string, readOnly: boolean) =>
    search({ useCase, scope: scopeWith({ readOnly }), documents: READ_ONLY_DOCUMENTS });

  it("filters the runnable query to tools that read or are known reads", () => {
    const filter = runnableFilter({ scope: scopeWith({ readOnly: true }), toolkits: [] });

    expect(KNOWN_READ_ONLY_TOOL_SLUGS).toEqual([
      "COMPOSIO_SEARCH_WEB",
      "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
      "COMPOSIO_SEARCH_NEWS",
      "COMPOSIO_SEARCH_IMAGE",
    ]);
    expect(filter).toContain("(readOnly = true OR id IN [");
    expect(
      Array.every(KNOWN_READ_ONLY_TOOL_SLUGS, (slug) =>
        filter.includes(JSON.stringify(composioDocumentId(slug))),
      ),
    ).toBe(true);
    expect(runnableFilter({ scope: scopeWith(), toolkits: [] })).not.toContain("readOnly");
  });

  it.effect("returns only Composio tools that read", () =>
    Effect.gen(function* () {
      const writable = slugsOf(yield* readOnlySearch("linear issue for a team", false));
      const readable = slugsOf(yield* readOnlySearch("linear issue for a team", true));

      expect(writable).toEqual(
        expect.arrayContaining(["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES"]),
      );
      expect(readable).toEqual(expect.arrayContaining(["LINEAR_LIST_ISSUES", "LINEAR_GET_ISSUE"]));
      expect(readable).not.toContain("LINEAR_CREATE_ISSUE");
      expect(readable).not.toContain("LINEAR_DELETE_ISSUE");
    }),
  );

  it.effect("returns only MCP tools that read", () =>
    Effect.gen(function* () {
      const readable = slugsOf(yield* readOnlySearch("tracker items", true));

      expect(readable).toContain("mcp_tracker__list_items");
      expect(readable).not.toContain("mcp_tracker__archive_items");
    }),
  );

  it.effect(
    "keeps the pinned web tools without a read-only tag and hides other untagged ones",
    () =>
      Effect.gen(function* () {
        const writable = slugsOf(
          yield* readOnlySearch("search the web and read a page URL", false),
        );
        const readable = slugsOf(yield* readOnlySearch("search the web and read a page URL", true));

        expect(writable).toEqual(
          expect.arrayContaining([
            "COMPOSIO_SEARCH_WEB",
            "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
            "COMPOSIO_SEARCH_TRENDS",
          ]),
        );
        expect(readable).toEqual(
          expect.arrayContaining(["COMPOSIO_SEARCH_WEB", "COMPOSIO_SEARCH_FETCH_URL_CONTENT"]),
        );
        expect(readable).not.toContain("COMPOSIO_SEARCH_TRENDS");
      }),
  );
});
