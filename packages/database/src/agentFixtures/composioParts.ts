import type { ToolPartState } from "./types";
import { toolInvocation } from "./toolInvocation";

const SESSION = { id: "ltkssession", generate_id: false, instructions: "Reuse this session id." };

const TIME_INFO = {
  current_time_utc: "2026-01-01T00:00:00.000Z",
  current_time_utc_epoch_seconds: 1_767_225_600,
  message: "Times are UTC.",
};

export type SearchSubject = "none" | "empty" | "single" | "unnamed" | "many";

const SEARCH_QUERIES = {
  none: undefined,
  empty: [],
  single: [{ use_case: "find the issues assigned to me this sprint" }],
  unnamed: [{ use_case: "" }],
  many: [
    { use_case: "find the issues assigned to me this sprint" },
    { use_case: "post a summary to the design channel" },
    { use_case: "check which pull requests are waiting on me" },
  ],
} satisfies Record<SearchSubject, { use_case: string }[] | undefined>;

const searchResults = (queries: { use_case: string }[] | undefined) =>
  (queries ?? []).map((query, index) => ({
    index,
    use_case: query.use_case,
    primary_tool_slugs: ["LINEAR_LIST_ISSUES"],
    related_tool_slugs: ["LINEAR_GET_ISSUE"],
    toolkits: ["linear"],
    reasoning: "Linear exposes a direct listing endpoint for this use case.",
    task_difficulty: "low",
  }));

interface SearchToolsPartOptions {
  state: ToolPartState;
  subject: SearchSubject;
  ordinal: number;
}

export const searchToolsPart = ({ state, subject, ordinal }: SearchToolsPartOptions) => ({
  type: "tool-COMPOSIO_SEARCH_TOOLS" as const,
  ...toolInvocation({
    state,
    toolCallId: `ltksst${ordinal}`,
    input: { queries: SEARCH_QUERIES[subject] ?? [] },
    output: {
      successful: true,
      error: null,
      data: {
        results: searchResults(SEARCH_QUERIES[subject]),
        tool_schemas: {},
        toolkit_connection_statuses: [],
        time_info: TIME_INFO,
        session: SESSION,
        next_steps_guidance: ["Call COMPOSIO_MULTI_EXECUTE_TOOL with the primary slugs."],
      },
    },
    errorText: "Composio tool search timed out after 30s.",
  }),
});

export type WorkbenchThought = "absent" | "plain" | "punctuated";

const WORKBENCH_THOUGHT = {
  absent: undefined,
  plain: "Reconcile the two event counts",
  punctuated: "Reconcile the two event counts.",
} satisfies Record<WorkbenchThought, string | undefined>;

interface WorkbenchPartOptions {
  state: ToolPartState;
  thought: WorkbenchThought;
  ordinal: number;
}

export const workbenchPart = ({ state, thought, ordinal }: WorkbenchPartOptions) => ({
  type: "tool-COMPOSIO_REMOTE_WORKBENCH" as const,
  ...toolInvocation({
    state,
    toolCallId: `ltkswb${ordinal}`,
    input: {
      code_to_execute: "import pandas as pd\nprint(pd.read_json('events.json').shape)",
      thought: WORKBENCH_THOUGHT[thought],
      session_id: SESSION.id,
    },
    output: {
      successful: true,
      error: null,
      data: {
        results: "(240, 6)",
        stdout: "(240, 6)\n",
        stderr: "",
        session: { id: SESSION.id, instructions: "Reuse this sandbox." },
      },
    },
    errorText: "The workbench sandbox exited with status 137.",
  }),
});

export const MULTI_EXECUTE_SLUGS = {
  single: ["LINEAR_LIST_ISSUES"],
  repeated: ["LINEAR_LIST_ISSUES", "LINEAR_GET_ISSUE", "LINEAR_CREATE_ISSUE"],
  spread: ["GMAIL_SEND_EMAIL", "LINEAR_CREATE_ISSUE", "SLACK_SEND_MESSAGE", "NOTION_CREATE_PAGE"],
} as const;

export type MultiExecuteSpread = keyof typeof MULTI_EXECUTE_SLUGS;

interface MultiExecutePartOptions {
  state: ToolPartState;
  spread: MultiExecuteSpread;
  ordinal: number;
}

export const multiExecutePart = ({ state, spread, ordinal }: MultiExecutePartOptions) => {
  const slugs = MULTI_EXECUTE_SLUGS[spread];

  return {
    type: "tool-COMPOSIO_MULTI_EXECUTE_TOOL" as const,
    ...toolInvocation({
      state,
      toolCallId: `ltksmx${ordinal}`,
      input: {
        tools: slugs.map((slug) => ({ tool_slug: slug, arguments: { limit: 20 } })),
        sync_response_to_workbench: false,
        thought: "Fan the reads out in one round trip",
      },
      output: {
        successful: true,
        error: null,
        data: {
          results: slugs.map((slug, index) => ({
            tool_slug: slug,
            index,
            error: null,
            response: { ok: true },
          })),
          total_count: slugs.length,
          success_count: slugs.length,
          error_count: 0,
        },
      },
      errorText: "Two of four tool calls failed with 401.",
    }),
  };
};

export const inertToolSchemasPart = (ordinal: number) => ({
  type: "tool-COMPOSIO_GET_TOOL_SCHEMAS" as const,
  ...toolInvocation({
    state: "output-available" as const,
    toolCallId: `ltksgs${ordinal}`,
    input: { tool_slugs: ["LINEAR_LIST_ISSUES"] },
    output: { successful: true, error: null, data: { success: true, tool_schemas: {} } },
    errorText: "",
  }),
});

export const inertManageConnectionsPart = (ordinal: number) => ({
  type: "tool-COMPOSIO_MANAGE_CONNECTIONS" as const,
  ...toolInvocation({
    state: "output-available" as const,
    toolCallId: `ltksmn${ordinal}`,
    input: { toolkits: ["linear"] },
    output: {
      successful: true,
      error: null,
      data: {
        message: "Linear is already connected.",
        results: { linear: { toolkit: "linear", status: "active" as const } },
      },
    },
    errorText: "",
  }),
});
