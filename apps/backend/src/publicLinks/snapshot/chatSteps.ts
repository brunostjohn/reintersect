import type { TranscriptItemPreview } from "@reintersect/database/agentTranscript";
import type { PublicChatPart, PublicChatStepIcon } from "@reintersect/effect/types";
import { m } from "@reintersect/copy/messages";
import { BROWSER_TOOL_NAMES, harnessToolName } from "@reintersect/database/agentTranscript";
import { Array, HashMap, Match, Option, pipe, Schema, String } from "effect";

type ChatStepPart = Extract<PublicChatPart, { readonly _tag: "step" }>;

const WEB_SEARCH_SLUG_PREFIX = "COMPOSIO_SEARCH_";

const TOOL_SEARCH_SLUG = "COMPOSIO_SEARCH_TOOLS";

const MCP_TOOL_PREFIX = "mcp__";

const CONNECTOR_WORKBENCH_TOOL_NAME = "ConnectorWorkbench";

const SubagentPreview = Schema.Struct({ input: Schema.Struct({ description: Schema.String }) });

const ToolCallPreview = Schema.Struct({ toolCallId: Schema.String });

const UnwatchedVideoPreview = Schema.Struct({
  output: Schema.Struct({ status: Schema.Literal("still_processing", "failed") }),
});

const ExecutePreview = Schema.Struct({
  type: Schema.Literal("tool-ExecuteConnectorTools"),
  input: Schema.Struct({
    tools: Schema.Array(Schema.Struct({ tool_slug: Schema.optional(Schema.String) })),
  }),
});

const step = (title: string, icon: PublicChatStepIcon): ChatStepPart => ({
  _tag: "step",
  title,
  icon,
  count: 1,
});

const webSearchStep = () => step(m.public_links_steps_web_search(), "search");

const connectedAppStep = () => step(m.public_links_steps_connected_app(), "toolkit");

const isWebSearchSlug = (slug: string) =>
  slug.startsWith(WEB_SEARCH_SLUG_PREFIX) && slug !== TOOL_SEARCH_SLUG;

const nonBlank = (text: string) => Option.filter(Option.some(String.trim(text)), String.isNonEmpty);

const executedSlugs = (preview: TranscriptItemPreview) =>
  pipe(
    Schema.decodeUnknownOption(ExecutePreview)(preview),
    Option.map(({ input }) =>
      Array.filterMap(input.tools, ({ tool_slug }) => Option.fromNullable(tool_slug)),
    ),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );

export const connectorToolSlugs = (preview: TranscriptItemPreview) =>
  Array.filter(executedSlugs(preview), (slug) => !isWebSearchSlug(slug));

const connectorStep = (slug: string, toolkitNames: HashMap.HashMap<string, string>) =>
  isWebSearchSlug(slug)
    ? webSearchStep()
    : Option.match(HashMap.get(toolkitNames, slug), {
        onNone: connectedAppStep,
        onSome: (toolkit) => step(m.public_links_steps_toolkit({ toolkit }), "toolkit"),
      });

const connectorSteps = (
  preview: TranscriptItemPreview,
  toolkitNames: HashMap.HashMap<string, string>,
) =>
  Array.match(executedSlugs(preview), {
    onEmpty: () => [connectedAppStep()],
    onNonEmpty: (slugs) =>
      Array.dedupeWith(
        Array.map(slugs, (slug) => connectorStep(slug, toolkitNames)),
        (left, right) => left.title === right.title,
      ),
  });

const subagentStep = (
  preview: TranscriptItemPreview,
  taskDescriptions: HashMap.HashMap<string, string>,
) =>
  Option.match(
    pipe(
      Schema.decodeUnknownOption(SubagentPreview)(preview),
      Option.flatMap(({ input }) => nonBlank(input.description)),
      Option.orElse(() =>
        pipe(
          Schema.decodeUnknownOption(ToolCallPreview)(preview),
          Option.flatMap(({ toolCallId }) => HashMap.get(taskDescriptions, toolCallId)),
          Option.flatMap(nonBlank),
        ),
      ),
    ),
    {
      onNone: () => step(m.public_links_steps_subagent_untitled(), "bot"),
      onSome: (description) => step(m.public_links_steps_subagent({ description }), "bot"),
    },
  );

const videoWaitStep = (preview: TranscriptItemPreview) =>
  Option.match(Schema.decodeUnknownOption(UnwatchedVideoPreview)(preview), {
    onNone: () => step(m.public_links_steps_video_watched(), "eye"),
    onSome: () => step(m.public_links_steps_video_waited(), "eye"),
  });

const isBrowserTool = (name: string) => Array.contains<string>(BROWSER_TOOL_NAMES, name);

const isConnectedAppTool = (name: string) =>
  name === CONNECTOR_WORKBENCH_TOOL_NAME || name.startsWith(MCP_TOOL_PREFIX);

const namedStep = (name: string) =>
  Match.value(name).pipe(
    Match.when(
      Match.is("bash", "Monitor", "RunCommand", "StartCommand", "RunCode", "AwaitTasks"),
      () => step(m.public_links_steps_command(), "terminal"),
    ),
    Match.when(Match.is("read", "view_image", "ReadFile", "GitStatus", "GitDiff", "LSP"), () =>
      step(m.public_links_steps_read_files(), "file"),
    ),
    Match.when(Match.is("glob", "grep", "ListFiles", "SearchFiles"), () =>
      step(m.public_links_steps_search_files(), "folderSearch"),
    ),
    Match.when(
      Match.is(
        "write",
        "edit",
        "NotebookEdit",
        "apply_patch",
        "fileChange",
        "EditFile",
        "CreateFile",
        "DeleteFile",
      ),
      () => step(m.public_links_steps_edit_files(), "pencil"),
    ),
    Match.when(
      Match.is(
        "SetTodos",
        "TodoWrite",
        "AddTodo",
        "MarkTodoDone",
        "UpdateTodoStatus",
        "update_plan",
        "TaskCreate",
        "TaskGet",
        "TaskUpdate",
        "TaskList",
        "ExitPlanMode",
      ),
      () => step(m.public_links_steps_plan(), "listTodo"),
    ),
    Match.when("multiChoice", () => step(m.public_links_steps_question(), "questions")),
    Match.when("createConnection", () => step(m.public_links_steps_connection(), "connection")),
    Match.when(Match.is("ViewAsset", "FindInAsset", "RenderAssetPage", "DownloadAsset"), () =>
      step(m.public_links_steps_attachment(), "file"),
    ),
    Match.when(Match.is("ViewLink", "FindInLink", "WebFetch"), () =>
      step(m.public_links_steps_web_page(), "globe"),
    ),
    Match.when("webSearch", webSearchStep),
    Match.when(Match.is("LookupEmoji", "ListEmojis"), () =>
      step(m.public_links_steps_emoji(), "smile"),
    ),
    Match.when(
      Match.is("SendMessage", "send_input", "wait_agent", "close_agent", "resume_agent"),
      () => step(m.public_links_steps_subagent_check_in(), "bot"),
    ),
    Match.when(isBrowserTool, () => step(m.public_links_steps_browser(), "pointer")),
    Match.when("CommitChanges", () => step(m.public_links_steps_commit(), "git")),
    Match.when(
      Match.is(
        "SubmitDraftPullRequest",
        "MarkPullRequestReady",
        "ClosePullRequest",
        "CheckPullRequest",
        "SubmitWorkspaceConfigurationPullRequest",
      ),
      () => step(m.public_links_steps_pull_request(), "pullRequest"),
    ),
    Match.when("Skill", () => step(m.public_links_steps_skill(), "skill")),
    Match.when(isConnectedAppTool, connectedAppStep),
    Match.orElse(() => step(m.public_links_steps_tool(), "tools")),
  );

export interface PublicChatStepsOptions {
  readonly preview: TranscriptItemPreview;
  readonly toolkitNames: HashMap.HashMap<string, string>;
  readonly taskDescriptions: HashMap.HashMap<string, string>;
}

export const publicChatSteps = ({
  preview,
  toolkitNames,
  taskDescriptions,
}: PublicChatStepsOptions) =>
  Option.match(
    Option.filter(harnessToolName(preview), () => !("hidden" in preview)),
    {
      onNone: (): ReadonlyArray<ChatStepPart> => [],
      onSome: (name) =>
        Match.value(name).pipe(
          Match.when(Match.is("Agent", "Task"), () => [subagentStep(preview, taskDescriptions)]),
          Match.when("ExecuteConnectorTools", () => connectorSteps(preview, toolkitNames)),
          Match.when("WaitForVideo", () => [videoWaitStep(preview)]),
          Match.orElse(() => [namedStep(name)]),
        ),
    },
  );

const sameStep = (left: PublicChatPart, right: PublicChatPart) =>
  left._tag === "step" && right._tag === "step" && left.title === right.title;

export const mergeChatParts = (parts: ReadonlyArray<PublicChatPart>) =>
  Array.match(parts, {
    onEmpty: (): ReadonlyArray<PublicChatPart> => [],
    onNonEmpty: (present) =>
      Array.map(Array.groupWith(present, sameStep), (group): PublicChatPart => {
        const head = Array.headNonEmpty(group);

        return head._tag === "step" ? { ...head, count: group.length } : head;
      }),
  });
