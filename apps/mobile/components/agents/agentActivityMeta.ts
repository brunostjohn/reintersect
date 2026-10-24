import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { midSentence } from "@reintersect/database/agentTranscript";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema/connectorTools";
import { Option, Schema } from "effect";
import {
  Ban,
  CircleCheck,
  CodeXml,
  Eye,
  FileCode,
  FlaskConical,
  FolderSearch,
  GitCommitHorizontal,
  GitPullRequest,
  Hammer,
  ListTodo,
  MessageCircleQuestionMark,
  Pencil,
  PlugZap,
  Search,
  Send,
  SquareTerminal,
  TriangleAlert,
  Upload,
} from "lucide-react-native";
import { decoded } from "@/components/agents/AgentToolOutputSchemas";
import { toolSearchViewOf } from "@/lib/agents/connectorSearch";
import { hostedRepositoryTitle } from "@/lib/agents/hostedRepositoryTitles";

const SEARCH_CONNECTOR_TOOLS = CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS;

const EXECUTE_CONNECTOR_TOOLS = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

export const isConnectorExecuteTool = (name: string) => name === EXECUTE_CONNECTOR_TOOLS;

export const isConnectorSearchTool = (name: string) => name === SEARCH_CONNECTOR_TOOLS;

const SearchToolsInput = Schema.Struct({
  queries: Schema.optional(
    Schema.Array(Schema.Struct({ use_case: Schema.optional(Schema.String) })),
  ),
});

interface SearchToolsTitleOptions {
  input: unknown;
  output?: unknown;
  state: string;
}

const searchSubject = ({ input, output }: SearchToolsTitleOptions) => {
  const queries = decoded(SearchToolsInput, input)?.queries ?? [];
  if (queries.length === 0) return m.agents_activity_tool_search_tools();
  if (queries.length > 1)
    return m.agents_activity_tool_search_counted_tools({ count: queries.length });
  const useCase = queries[0]?.use_case?.trim();
  const toolkits = Option.match(toolSearchViewOf(output), {
    onNone: (): readonly string[] => [],
    onSome: ({ queries: found }) => found[0]?.toolkits ?? [],
  });
  return useCase
    ? m.agents_activity_tool_search_tool_that_can({ useCase: midSentence(useCase, toolkits) })
    : m.agents_activity_tool_search_a_tool();
};

export const searchToolsTitle = (options: SearchToolsTitleOptions) => {
  if (options.state === "output-error") return m.agents_activity_tool_search_failed();
  if (options.state === "output-denied") return m.agents_activity_tool_search_declined();
  const subject = searchSubject(options);
  return options.state === "output-available"
    ? m.agents_activity_tool_search_searched({ subject })
    : m.agents_activity_tool_search_searching({ subject });
};

const WaitForVideoOutput = Schema.Struct({
  status: Schema.optional(Schema.String),
  fileName: Schema.optional(Schema.String),
});

const waitedForVideoTitle = (output: unknown) => {
  const settled = decoded(WaitForVideoOutput, output);
  const fileName = settled?.fileName?.trim();

  if (settled?.status === "still_processing") {
    return m.agents_activity_wait_for_video_still_processing();
  }
  if (settled?.status === "failed") return m.agents_activity_wait_for_video_unprocessed();

  return fileName
    ? m.agents_activity_wait_for_video_watched_named({ fileName })
    : m.agents_activity_wait_for_video_watched();
};

const waitForVideoTitle = ({ output, state }: SearchToolsTitleOptions) => {
  if (state === "output-error") return m.agents_activity_wait_for_video_failed();
  if (state === "output-denied") return m.agents_activity_wait_for_video_declined();

  return state === "output-available"
    ? waitedForVideoTitle(output)
    : m.agents_activity_wait_for_video_waiting();
};

interface ActivityMeta {
  title: string;
  icon: LucideIcon;
}

export const activityMeta = (name: string): ActivityMeta => {
  switch (name) {
    case "ViewAsset":
      return { title: m.agents_activity_view_asset_viewing(), icon: FileCode };
    case "WaitForVideo":
      return { title: m.agents_activity_wait_for_video_waiting(), icon: Eye };
    case SEARCH_CONNECTOR_TOOLS:
      return {
        title: m.agents_activity_tool_search_searched({
          subject: m.agents_activity_tool_search_tools(),
        }),
        icon: Search,
      };
    case "FindInAsset":
    case "SearchReintersect":
      return { title: m.agents_activity_coding_searching_files(), icon: Search };
    case "GitDiff":
      return { title: m.agents_activity_coding_reviewed_changes(), icon: GitCommitHorizontal };
    case "EditFile":
      return { title: m.agents_activity_coding_action_edit_file(), icon: Pencil };
    case "CreateFile":
      return { title: m.agents_activity_coding_action_create_file(), icon: FileCode };
    case "DeleteFile":
      return { title: m.agents_activity_coding_action_delete_file(), icon: FileCode };
    case "PublishFiles":
      return { title: m.agents_activity_coding_publishing_files(), icon: Upload };
    case "CommitChanges":
      return { title: m.agents_activity_coding_committing_changes(), icon: GitCommitHorizontal };
    case "SubmitDraftPullRequest":
      return {
        title: m.agents_activity_coding_opened_a_draft_pull_request(),
        icon: GitPullRequest,
      };
    case "CheckPullRequest":
      return { title: m.agents_activity_coding_checking_pull_request(), icon: GitPullRequest };
    case "StartPreview":
      return { title: m.agents_activity_coding_publishing_previews(), icon: CircleCheck };
    case "ListPreviews":
      return { title: m.agents_activity_coding_checking_the_previews(), icon: CircleCheck };
    case "SetTodos":
      return { title: m.agents_activity_todo_updating_todos(), icon: ListTodo };
    case "RunCommand":
    case "StartCommand":
    case "RunCode":
      return { title: m.agents_activity_coding_running_command(), icon: SquareTerminal };
    case "multiChoice":
      return { title: m.agents_activity_questions_asking(), icon: MessageCircleQuestionMark };
    case "createConnection":
      return { title: m.agents_activity_connection_requesting_access(), icon: PlugZap };
    case EXECUTE_CONNECTOR_TOOLS:
      return { title: m.mobile_agent_activity(), icon: PlugZap };
    case "ShowAppPreview":
      return { title: m.agents_activity_app_builder_sharing_preview(), icon: CodeXml };
    case "TryAppPreview":
      return { title: m.agents_activity_app_builder_trying_preview(), icon: FlaskConical };
    case "ProposeAppPublish":
      return { title: m.agents_activity_app_builder_asking_to_publish(), icon: Send };
    case "LinkAppRepository":
      return {
        title: m.agents_activity_app_builder_linking_repository(),
        icon: GitCommitHorizontal,
      };
    case "ListHostedRepositories":
      return { title: m.agents_activity_hosted_repository_listing(), icon: FolderSearch };
    case "CreateHostedRepository":
      return { title: m.agents_activity_hosted_repository_creating(), icon: GitCommitHorizontal };
    case "CloneHostedRepository":
      return { title: m.agents_activity_hosted_repository_cloning(), icon: GitCommitHorizontal };
    case "PullHostedRepository":
      return { title: m.agents_activity_hosted_repository_pulling(), icon: GitCommitHorizontal };
    case "PushHostedRepository":
      return { title: m.agents_activity_hosted_repository_pushing(), icon: Upload };
    default:
      return { title: m.mobile_agent_activity(), icon: Hammer };
  }
};

const INERT_TOOL_NAMES: ReadonlySet<string> = new Set([
  CONNECTOR_TOOL_NAMES.COMPOSIO_GET_TOOL_SCHEMAS,
  CONNECTOR_TOOL_NAMES.COMPOSIO_MANAGE_CONNECTIONS,
  "ListRepositories",
  "CheckCommand",
  "CheckTasks",
  "ReadCommandOutput",
  "SendCommandInput",
  "StopCommand",
]);

interface ToolPartLike {
  type: string;
  toolName?: string;
}

export const toolPartName = (part: ToolPartLike) =>
  part.type === "dynamic-tool" ? (part.toolName ?? "") : part.type.slice("tool-".length);

export const isInertToolPart = (part: ToolPartLike) =>
  (part.type.startsWith("tool-") || part.type === "dynamic-tool") &&
  INERT_TOOL_NAMES.has(toolPartName(part));

const connectedAppsTitle = (state: string) => {
  const names = m.agents_activity_apps_the_connected_apps();
  if (state === "output-error") return m.agents_activity_apps_failed({ names });
  if (state === "output-denied") return m.agents_activity_apps_declined({ names });
  return state === "output-available"
    ? m.agents_activity_apps_used_connected_apps()
    : m.agents_activity_apps_using_connected_apps();
};

interface ActivityTitleOptions extends SearchToolsTitleOptions {
  name: string;
}

const ownTitle = ({ name, input, output, state }: ActivityTitleOptions) => {
  if (isConnectorSearchTool(name)) return searchToolsTitle({ input, output, state });
  if (name === "WaitForVideo") return waitForVideoTitle({ input, output, state });
  if (state === "output-available") {
    const hosted = hostedRepositoryTitle({ name, output });

    if (hosted !== undefined) return hosted;
  }
  if (isConnectorExecuteTool(name)) return connectedAppsTitle(state);
  if (name === "multiChoice" && state === "output-error")
    return m.agents_activity_questions_failed();
  if (name === "multiChoice" && state === "output-denied")
    return m.agents_activity_questions_declined();
  return undefined;
};

export const activityTitle = (options: ActivityTitleOptions) => {
  const own = ownTitle(options);
  if (own !== undefined) return own;
  const { title } = activityMeta(options.name);
  if (options.state === "output-error") return `${title} · ${m.common_status_failed()}`;
  if (options.state === "output-denied") return `${title} · ${m.mobile_agent_approval_denied()}`;
  return title;
};

export const activityIcon = (name: string, state: string) => {
  if (state === "output-error") return TriangleAlert;
  if (state === "output-denied") return Ban;
  return activityMeta(name).icon;
};
