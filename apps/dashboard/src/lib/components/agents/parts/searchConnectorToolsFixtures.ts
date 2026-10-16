const AGENT_REASON = "Call createConnection with this toolkit so the member can connect it.";

const SEND_NOTES = "send the launch notes to the team";

const FIND_CHECKLIST = "find the launch checklist page";

const BOOK_ROOM = "book a meeting room for Friday";

const QUERIES = [{ use_case: SEND_NOTES }, { use_case: FIND_CHECKLIST }, { use_case: BOOK_ROOM }];

interface StorySearchPartOptions {
  readonly toolCallId: string;
  readonly output?: unknown;
  readonly state?: string;
}

export const storySearchPart = ({
  toolCallId,
  output,
  state = "output-available",
}: StorySearchPartOptions) => ({
  type: "tool-SearchConnectorTools",
  toolCallId,
  state,
  input: { queries: QUERIES },
  ...(output === undefined ? {} : { output }),
});

export const STORY_SEARCH_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: SEND_NOTES,
        primary_tool_slugs: ["GMAIL_SEND_EMAIL", "SLACK_SEND_MESSAGE"],
        related_tool_slugs: ["GMAIL_CREATE_EMAIL_DRAFT"],
        toolkits: ["gmail", "slack"],
      },
      {
        index: 1,
        use_case: FIND_CHECKLIST,
        primary_tool_slugs: ["mcp_notion__search_pages"],
        related_tool_slugs: ["LINEAR_LIST_ISSUES"],
        toolkits: ["notion", "linear"],
      },
      {
        index: 2,
        use_case: BOOK_ROOM,
        primary_tool_slugs: [],
        related_tool_slugs: [],
        toolkits: [],
      },
    ],
    tool_schemas: {},
    toolkit_connection_statuses: [
      {
        toolkit: "gmail",
        source: "composio",
        has_active_connection: true,
        auth_type: "user",
        healthy: true,
        status_message: "Connected.",
      },
      {
        toolkit: "linear",
        source: "composio",
        has_active_connection: true,
        auth_type: "user",
        healthy: false,
        status_message: "Linear rejected the last calls. Ask the member to reconnect it.",
      },
    ],
    connect_suggestions: [
      {
        toolkit: "googlecalendar",
        source: "composio",
        name: "Google Calendar",
        reason: AGENT_REASON,
      },
      { toolkit: "deploys", source: "mcp", name: "Acme Deploys", reason: AGENT_REASON },
    ],
  },
};

export const STORY_SEARCH_WORKSPACE_OUTPUT = {
  ...STORY_SEARCH_OUTPUT,
  data: {
    ...STORY_SEARCH_OUTPUT.data,
    toolkit_connection_statuses: [
      {
        toolkit: "hubspot",
        source: "composio",
        has_active_connection: true,
        auth_type: "workspace",
        healthy: false,
        status_message: "HubSpot rejected the last calls. Ask an admin to reconnect it.",
      },
    ],
    connect_suggestions: [],
  },
};

export const STORY_SEARCH_NOTHING_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: BOOK_ROOM,
        primary_tool_slugs: [],
        related_tool_slugs: [],
        toolkits: [],
      },
    ],
    tool_schemas: {},
    toolkit_connection_statuses: [],
    connect_suggestions: [],
  },
};

export const STORY_SEARCH_OLD_OUTPUT = {
  successful: true,
  error: null,
  data: {
    results: [
      {
        index: 0,
        use_case: SEND_NOTES,
        primary_tool_slugs: ["GMAIL_SEND_EMAIL"],
        related_tool_slugs: [],
        toolkits: ["gmail"],
        reasoning: "Gmail sends email.",
        task_difficulty: "easy",
      },
    ],
    tool_schemas: {},
    toolkit_connection_statuses: [
      {
        toolkit: "gmail",
        description: "Gmail",
        has_active_connection: true,
        connection_details: {},
        status_message: "Connected.",
      },
    ],
    time_info: {
      current_time_utc: "2026-10-15T09:00:00Z",
      current_time_utc_epoch_seconds: 1_792_054_800,
      message: "",
    },
    session: { id: "session-story", generate_id: false, instructions: "" },
    next_steps_guidance: [],
  },
};
