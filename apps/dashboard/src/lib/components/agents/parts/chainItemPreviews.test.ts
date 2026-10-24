import type { ToolPartState } from "@reintersect/database/agentFixtures";
import type { PartActivity, ToolMetadataEntry } from "./activity";
import type { ChainPart, PartByType } from "./types";
import { TOOL_PART_STATES } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import { getConnectionActivity } from "$lib/components/agents/integrations/connectionActivity";
import {
  getAddTodoActivity,
  getMarkTodoDoneActivity,
  getMultiChoiceActivity,
  getMultiExecuteToolSlugs,
  getSearchToolsActivity,
  getTodoActivity,
  getUpdateTodoStatusActivity,
  getWorkbenchActivity,
} from "./activity";
import {
  getFindInAssetActivity,
  getRenderAssetPageActivity,
  getViewAssetActivity,
  getWaitForVideoActivity,
} from "./assetActivity";
import { previewOf } from "./chainPreviewFixtures";
import { getListEmojisActivity, getLookupEmojiActivity } from "./emojiActivity";
import { getFindInLinkActivity, getViewLinkActivity } from "./linkActivity";
import { getWebSearchCalls } from "./webSearchSources";

interface ToolFixture {
  type: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

const toolPart =
  <Part extends ChainPart>({ type, input, output, errorText = "The tool failed." }: ToolFixture) =>
  (state: ToolPartState) =>
    ({
      type,
      toolCallId: `${type}-${state}`,
      state,
      ...(input !== undefined && { input }),
      ...(state === "output-available" && { output }),
      ...(state === "output-error" && { errorText }),
      ...(state.startsWith("approval-") && { approval: { id: `${type}-approval` } }),
    }) as unknown as Part;

interface LabelCasesOptions<Part extends ChainPart> {
  name: string;
  activity: (part: Part) => PartActivity;
  fixture: (state: ToolPartState) => Part;
}

const labelCases = <Part extends ChainPart>({ name, activity, fixture }: LabelCasesOptions<Part>) =>
  TOOL_PART_STATES.map((state) => {
    const part = fixture(state);

    return {
      name: `${name} ${state}`,
      full: () => activity(part),
      preview: () => activity(previewOf(part)),
    };
  });

const TODOS = [
  { id: "todo-1", status: "completed", title: "Read the schema" },
  { id: "todo-2", status: "in_progress", title: "Write the migration" },
  { id: "todo-3", status: "pending", title: "Update the docs" },
];

const TODO_RESULT = {
  todos: TODOS.map((todo) => ({ ...todo, description: "Keep the change small." })),
};

const LONG_TEXT = "Line of fetched page content. ".repeat(400);

const GMAIL_TOOLKIT = { slug: "gmail", name: "Gmail" };

const CONNECTION_OUTCOMES = [
  { toolkitSlug: "gmail", outcome: "connected" },
  { toolkitSlug: "gmail", outcome: "alreadyConnected" },
  { toolkitSlug: "gmail", outcome: "cancelled" },
  { toolkitSlug: "gmail", outcome: "failed", reason: "The sign-in window closed." },
];

const VIEW_ASSET_OUTPUTS = {
  outline: { delivery: "outline", pageCount: 40, summary: LONG_TEXT, outline: [] },
  pages: { delivery: "text", text: LONG_TEXT, range: { kind: "page", from: 3, to: 5 } },
  rows: {
    delivery: "text",
    text: LONG_TEXT,
    range: { kind: "sheet", from: 2, to: 2, label: "Q3", rows: { from: 1, to: 40 } },
  },
  video: {
    delivery: "text",
    text: LONG_TEXT,
    video: { fromMs: 60_000, toMs: 90_000, durationMs: 300_000 },
  },
};

const WAIT_FOR_VIDEO_OUTPUTS = {
  watched: {
    assetId: "asset-video",
    fileName: "demo.mp4",
    mediaCategory: "video",
    fileSize: 4096,
    delivery: "text",
    text: LONG_TEXT,
    video: { fromMs: 0, toMs: 90_000, durationMs: 90_000 },
  },
  stillProcessing: {
    status: "still_processing",
    assetId: "asset-video",
    waitedSeconds: 60,
    note: LONG_TEXT,
  },
  failed: { status: "failed", assetId: "asset-video", note: LONG_TEXT },
};

const VIEW_LINK_OUTPUTS = {
  read: { delivery: "text", text: LONG_TEXT },
  outline: { delivery: "outline", title: "Pricing", outline: [] },
  part: { delivery: "text", text: LONG_TEXT, range: { from: 2, to: 2 } },
  parts: { delivery: "text", text: LONG_TEXT, range: { from: 2, to: 4 } },
  unsupported: { delivery: "unsupported", note: "Binary file." },
};

const LABEL_CASES = [
  ...labelCases({
    name: "SetTodos",
    activity: getTodoActivity,
    fixture: toolPart<PartByType<"tool-SetTodos">>({
      type: "tool-SetTodos",
      input: { todos: TODOS },
      output: TODO_RESULT,
    }),
  }),
  ...labelCases({
    name: "TodoWrite",
    activity: getTodoActivity,
    fixture: toolPart<PartByType<"tool-TodoWrite">>({
      type: "tool-TodoWrite",
      input: {
        todos: [
          { content: "Run the tests", activeForm: "Running the tests", status: "in_progress" },
          { content: "Ship it", activeForm: "Shipping it", status: "pending" },
        ],
      },
    }),
  }),
  ...labelCases({
    name: "AddTodo",
    activity: getAddTodoActivity,
    fixture: toolPart<PartByType<"tool-AddTodo">>({
      type: "tool-AddTodo",
      input: { title: "Update the docs", description: "Mention the preview tier." },
      output: TODO_RESULT,
    }),
  }),
  ...labelCases({
    name: "MarkTodoDone",
    activity: getMarkTodoDoneActivity,
    fixture: toolPart<PartByType<"tool-MarkTodoDone">>({
      type: "tool-MarkTodoDone",
      input: { id: "todo-2" },
      output: TODO_RESULT,
    }),
  }),
  ...labelCases({
    name: "UpdateTodoStatus",
    activity: getUpdateTodoStatusActivity,
    fixture: toolPart<PartByType<"tool-UpdateTodoStatus">>({
      type: "tool-UpdateTodoStatus",
      input: { id: "todo-3", status: "in_progress" },
      output: TODO_RESULT,
    }),
  }),
  ...[[{ use_case: "list open issues" }], [{ use_case: "a" }, { use_case: "b" }]].flatMap(
    (queries) =>
      labelCases({
        name: `SearchConnectorTools ${queries.length}`,
        activity: getSearchToolsActivity,
        fixture: toolPart<PartByType<"tool-SearchConnectorTools">>({
          type: "tool-SearchConnectorTools",
          input: { queries, session: { generate_id: true } },
          output: { data: { results: [{ tool_slug: "LINEAR_LIST_ISSUES", schema: LONG_TEXT }] } },
        }),
      }),
  ),
  ...labelCases({
    name: "ConnectorWorkbench",
    activity: getWorkbenchActivity,
    fixture: toolPart<PartByType<"tool-ConnectorWorkbench">>({
      type: "tool-ConnectorWorkbench",
      input: { thought: "Count the open issues per team", code_to_execute: LONG_TEXT },
      output: { data: { stdout: LONG_TEXT } },
    }),
  }),
  ...labelCases({
    name: "multiChoice",
    activity: getMultiChoiceActivity,
    fixture: toolPart<PartByType<"tool-multiChoice">>({
      type: "tool-multiChoice",
      input: {
        questions: [
          { title: "Which inbox?", replies: [{ reply: "Support", replySubtitle: "Shared." }] },
          { title: "How far back?", replies: [{ reply: "A week", replySubtitle: "Seven days." }] },
        ],
      },
      output: {
        answers: [
          { question: "Which inbox?", selected: "reply", reply: "Support" },
          { question: "How far back?", selected: "skipped" },
        ],
      },
    }),
  }),
  ...CONNECTION_OUTCOMES.flatMap((output) =>
    [GMAIL_TOOLKIT, undefined].flatMap((toolkit) =>
      labelCases({
        name: `createConnection ${output.outcome} ${toolkit?.name ?? "unnamed"}`,
        activity: (part: PartByType<"tool-createConnection">) =>
          getConnectionActivity(part, toolkit),
        fixture: toolPart<PartByType<"tool-createConnection">>({
          type: "tool-createConnection",
          input: { toolkitSlug: "gmail", purpose: "read the threads waiting on you" },
          output,
        }),
      }),
    ),
  ),
  ...Object.entries(VIEW_ASSET_OUTPUTS).flatMap(([name, view]) =>
    labelCases({
      name: `ViewAsset ${name}`,
      activity: getViewAssetActivity,
      fixture: toolPart<PartByType<"tool-ViewAsset">>({
        type: "tool-ViewAsset",
        input: { assetId: "asset-1", page: 3, pageEnd: 5 },
        output: {
          assetId: "asset-1",
          fileName: "report.pdf",
          mediaCategory: "pdf",
          fileSize: 2048,
          url: "https://app.reintersect.com/files/asset-1",
          ...view,
        },
      }),
    }),
  ),
  ...[0, 3].flatMap((count) =>
    labelCases({
      name: `FindInAsset ${count}`,
      activity: getFindInAssetActivity,
      fixture: toolPart<PartByType<"tool-FindInAsset">>({
        type: "tool-FindInAsset",
        input: { assetId: "asset-1", query: "revenue" },
        output: {
          fileName: "report.pdf",
          results: Array.from({ length: count }, (_, index) => ({
            kind: "page",
            number: index + 1,
            excerpt: LONG_TEXT,
          })),
        },
      }),
    }),
  ),
  ...labelCases({
    name: "RenderAssetPage",
    activity: getRenderAssetPageActivity,
    fixture: toolPart<PartByType<"tool-RenderAssetPage">>({
      type: "tool-RenderAssetPage",
      input: { assetId: "asset-1", page: 4 },
      output: { fileName: "report.pdf", page: 4, pageCount: 12, delivery: "native" },
    }),
  }),
  ...Object.entries(WAIT_FOR_VIDEO_OUTPUTS).flatMap(([name, output]) =>
    labelCases({
      name: `WaitForVideo ${name}`,
      activity: getWaitForVideoActivity,
      fixture: toolPart<PartByType<"tool-WaitForVideo">>({
        type: "tool-WaitForVideo",
        input: { assetId: "asset-video", maxWaitSeconds: 300 },
        output,
      }),
    }),
  ),
  ...Object.entries(VIEW_LINK_OUTPUTS).flatMap(([name, view]) =>
    labelCases({
      name: `ViewLink ${name}`,
      activity: getViewLinkActivity,
      fixture: toolPart<PartByType<"tool-ViewLink">>({
        type: "tool-ViewLink",
        input: { url: "https://www.example.com/guides/pricing" },
        output: { url: "https://www.example.com/guides/pricing", ...view },
      }),
    }),
  ),
  ...[undefined, "Pricing guide"].flatMap((title) =>
    labelCases({
      name: `FindInLink ${title ?? "untitled"}`,
      activity: getFindInLinkActivity,
      fixture: toolPart<PartByType<"tool-FindInLink">>({
        type: "tool-FindInLink",
        input: { url: "https://www.example.com/guides/pricing", query: "annual billing" },
        output: {
          url: "https://www.example.com/guides/pricing",
          ...(title && { title }),
          matches: [{ excerpt: LONG_TEXT }],
        },
      }),
    }),
  ),
  ...[[":partyparrot:"], [":a:", ":b:", ":c:"]].flatMap((emojis) =>
    labelCases({
      name: `LookupEmoji ${emojis.length}`,
      activity: getLookupEmojiActivity,
      fixture: toolPart<PartByType<"tool-LookupEmoji">>({
        type: "tool-LookupEmoji",
        input: { emojis },
        output: {
          results: emojis.map((emoji) => ({
            name: emoji.replaceAll(":", ""),
            description: LONG_TEXT,
            source: { kind: "workspace" },
          })),
          notFound: [],
        },
        errorText: 'CustomEmojiNotFoundError: {"shortcode":"partyparrot"}',
      }),
    }),
  ),
  ...labelCases({
    name: "ListEmojis",
    activity: getListEmojisActivity,
    fixture: toolPart<PartByType<"tool-ListEmojis">>({
      type: "tool-ListEmojis",
      input: {},
      output: { emoji: [{ name: "partyparrot", description: LONG_TEXT }], truncated: false },
    }),
  }),
];

describe("chain step labels from previews", () => {
  it.each(LABEL_CASES)("labels $name like the full part", ({ full, preview }) => {
    expect(preview()).toStrictEqual(full());
  });
});

const SEARCH = { toolkitSlug: "composio_search", name: "Composio Search" };

const LINEAR = { toolkitSlug: "linear", name: "Linear" };

const EXECUTED_TOOLS = [
  { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "vercel ai sdk", num_results: 5 } },
  { tool_slug: "LINEAR_LIST_ISSUES", arguments: { team: "ENG", first: 50 } },
  { tool_slug: "COMPOSIO_SEARCH_NEWS", arguments: { query: "svelte 6" } },
  {
    tool_slug: "COMPOSIO_SEARCH_FETCH_URL_CONTENT",
    arguments: { urls: ["https://vercel.com/blog"] },
  },
  { tool_slug: "COMPOSIO_SEARCH_IMAGE", arguments: { query: "svelte logo" } },
];

const EXECUTED_RESPONSES = [
  {
    successful: true,
    data: {
      answer: LONG_TEXT,
      citations: [
        { id: "0", url: "https://vercel.com/blog/ai-sdk-6", title: "AI SDK 6" },
        { id: "1", url: "https://vercel.com/blog/ai-sdk-7", title: "AI SDK 7" },
        { id: "2", url: "https://fortune.com/a", publishedDate: "2026-06-01" },
      ],
    },
  },
  { successful: true, data: { issues: [{ title: "Fix the build", body: LONG_TEXT }] } },
  {
    successful: true,
    data: {
      news_results: [
        { link: "https://www.reuters.com/b", title: "Reuters", published_at: "2026-05-02" },
        { link: "not a url", title: "Broken" },
      ],
    },
  },
  {
    successful: true,
    data: { results: [{ id: "0", url: "https://vercel.com/blog", text: LONG_TEXT }] },
  },
  { successful: true, data: { images_results: [{ link: "https://svelte.dev/logo" }] } },
];

const executePart = toolPart<PartByType<"tool-ExecuteConnectorTools">>({
  type: "tool-ExecuteConnectorTools",
  input: {
    tools: EXECUTED_TOOLS,
    thought: "Research the release",
    sync_response_to_workbench: false,
  },
  output: {
    successful: true,
    error: null,
    data: {
      results: EXECUTED_RESPONSES.map((response, index) => ({
        tool_slug: EXECUTED_TOOLS[index]?.tool_slug,
        index,
        error: null,
        response,
      })),
      total_count: EXECUTED_TOOLS.length,
      success_count: EXECUTED_TOOLS.length,
      error_count: 0,
    },
  },
});

const EXECUTE_ENTRIES: ToolMetadataEntry[] = EXECUTED_TOOLS.map(({ tool_slug }) => ({
  toolSlug: tool_slug,
  metadata: tool_slug.startsWith("COMPOSIO_SEARCH") ? SEARCH : LINEAR,
}));

describe("multi-execute from previews", () => {
  it.each(TOOL_PART_STATES)("reads the same tool slugs and web searches while %s", (state) => {
    const part = executePart(state);
    const preview = previewOf(part);

    expect(getMultiExecuteToolSlugs(preview)).toStrictEqual(getMultiExecuteToolSlugs(part));
    expect(getWebSearchCalls(preview, EXECUTE_ENTRIES)).toStrictEqual(
      getWebSearchCalls(part, EXECUTE_ENTRIES),
    );
  });

  it("keeps every settled search's query and sources", () => {
    const calls = getWebSearchCalls(previewOf(executePart("output-available")), EXECUTE_ENTRIES);

    expect(calls.map(({ query, sources }) => [query, sources.map(({ url }) => url)])).toStrictEqual(
      [
        ["vercel ai sdk", ["https://vercel.com/blog/ai-sdk-6", "https://fortune.com/a"]],
        ["svelte 6", ["https://www.reuters.com/b"]],
        [undefined, ["https://vercel.com/blog"]],
        ["svelte logo", ["https://svelte.dev/logo"]],
      ],
    );
  });
});
