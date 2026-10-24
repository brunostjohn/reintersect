import type { ConversationType } from "@reintersect/database/browser";
import type { CodingPart, HarnessStep, HarnessToolSource, HarnessView } from "./types";
import {
  commandWaits,
  DYNAMIC_TOOL_PART_TYPE,
  unwrapShellCommand,
} from "@reintersect/database/agentTranscript";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import { Option, Schema, Struct } from "effect";
import { CODEX_AGENT_ACTIONS, codexAgentStep, sendMessageStep } from "./harnessAgentCalls";
import {
  fileChangePart,
  planTodoPart,
  readFilePart,
  runCommandPart,
  searchFilesPart,
  taskListTodoPart,
  todoWritePart,
} from "./harnessCoding";
import {
  decodedOf,
  harnessStepPart,
  monitorStep,
  planStep,
  skillStep,
  subagentStep,
  toolNameOf,
  toolStep,
  webPageStep,
  webSearchStep,
} from "./harnessSteps";

const UNSETTLED_STATES: ReadonlySet<string> = new Set(["input-streaming", "input-available"]);

const OWN_CHAIN_TOOL_TYPES: ReadonlySet<string> = new Set([
  "tool-multiChoice",
  "tool-createConnection",
  "tool-SetTodos",
  "tool-AddTodo",
  "tool-MarkTodoDone",
  "tool-UpdateTodoStatus",
  "tool-SearchConnectorTools",
  "tool-ExecuteConnectorTools",
  "tool-ConnectorWorkbench",
  "tool-ViewAsset",
  "tool-FindInAsset",
  "tool-RenderAssetPage",
  "tool-WaitForVideo",
  "tool-ViewLink",
  "tool-FindInLink",
  "tool-LookupEmoji",
  "tool-ListEmojis",
]);

const CODING_TOOL_NAMES: ReadonlySet<string> = new Set([
  "ListFiles",
  "ReadFile",
  "SearchFiles",
  "EditFile",
  "CreateFile",
  "WriteFile",
  "DeleteFile",
  "RunCommand",
  "StartCommand",
  "RunCode",
  "GitStatus",
  "GitDiff",
  "CommitChanges",
  "ShowPreview",
  "StartPreview",
  "StopPreview",
  "ListPreviews",
  "PublishFiles",
  "OpenRepository",
  "SubmitDraftPullRequest",
  "CheckPullRequest",
  "MarkPullRequestReady",
  "ClosePullRequest",
]);

const HarnessToolPartSchema = Schema.Struct({
  type: Schema.String,
  toolCallId: Schema.String,
  toolName: Schema.optional(Schema.String),
  state: Schema.String,
  input: Schema.optional(Schema.Unknown),
  rawInput: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
  errorText: Schema.optional(Schema.String),
  providerExecuted: Schema.optional(Schema.Boolean),
  hasDetail: Schema.optional(Schema.Boolean),
  stopped: Schema.optional(Schema.Boolean),
});

const BackgroundInput = Schema.Struct({
  command: Schema.String,
  description: Schema.optional(Schema.String),
  run_in_background: Schema.optional(Schema.Boolean),
});

const BackgroundTask = Schema.Struct({ backgroundTaskId: Schema.String });

const HIDDEN: HarnessView = { kind: "hidden" };

const step = (part: HarnessToolSource, harnessStep: HarnessStep): HarnessView => ({
  kind: "step",
  part: harnessStepPart(part, harnessStep),
});

const coding = (part: CodingPart): HarnessView => ({ kind: "coding", part });

const codingOr = (part: Option.Option<CodingPart>, fallback: () => HarnessView) =>
  Option.match(part, { onNone: fallback, onSome: coding });

export const isHarnessConversation = (conversationType: ConversationType) =>
  Object.hasOwn(HARNESS_MODEL_PROVIDER, conversationType);

const commandView = (part: typeof HarnessToolPartSchema.Type, live: boolean) => {
  const input = decodedOf(BackgroundInput, part.input);
  const background =
    input !== undefined &&
    (input.run_in_background === true || Schema.is(BackgroundTask)(part.output));

  if (background)
    return step(part, {
      kind: "backgroundCommand",
      command: unwrapShellCommand(input.command),
      description: input.description,
    });

  if (
    live &&
    part.state === "input-available" &&
    !part.stopped &&
    input !== undefined &&
    commandWaits(input.command)
  )
    return step(part, {
      kind: "monitor",
      command: unwrapShellCommand(input.command),
      description: input.description,
    });

  return coding(runCommandPart(part));
};

const todoView = (part: HarnessToolSource, todo: Option.Option<CodingPart>) =>
  codingOr(todo, () => (UNSETTLED_STATES.has(part.state) ? HIDDEN : step(part, toolStep(part))));

const builtinView = (
  part: typeof HarnessToolPartSchema.Type,
  live: boolean,
): Option.Option<HarnessView> => {
  const name = toolNameOf(part);
  const action = CODEX_AGENT_ACTIONS[name];

  if (action !== undefined) return Option.some(step(part, codexAgentStep(part, action)));

  switch (name) {
    case "read":
    case "view_image":
      return Option.some(coding(readFilePart(part)));
    case "glob":
    case "grep":
      return Option.some(coding(searchFilesPart(part)));
    case "write":
    case "edit":
    case "NotebookEdit":
    case "apply_patch":
      return Option.some(coding(fileChangePart(part)));
    case "bash":
      return Option.some(commandView(part, live));
    case "webSearch":
      return Option.some(step(part, webSearchStep(part)));
    case "WebFetch":
      return Option.some(step(part, webPageStep(part)));
    case "Agent":
    case "Task":
      return Option.some(step(part, subagentStep(part)));
    case "SendMessage":
      return Option.some(step(part, sendMessageStep(part)));
    case "Skill":
      return Option.some(step(part, skillStep(part)));
    case "ExitPlanMode":
      return Option.some(step(part, planStep(part)));
    case "Monitor":
      return Option.some(step(part, monitorStep(part)));
    case "TodoWrite":
      return Option.some(todoView(part, todoWritePart(part)));
    case "update_plan":
      return Option.some(todoView(part, planTodoPart(part)));
    case "TaskCreate":
    case "TaskGet":
    case "TaskUpdate":
    case "TaskList":
      return Option.some(codingOr(taskListTodoPart(part), () => HIDDEN));
    default:
      return Option.none();
  }
};

const unknownView = (part: HarnessToolSource) => {
  if (OWN_CHAIN_TOOL_TYPES.has(part.type)) return Option.none();
  if (!(part.hasDetail !== undefined || part.providerExecuted === true)) return Option.none();

  return Option.some(step(part, toolStep(part)));
};

const stoppedView = (view: HarnessView): HarnessView => {
  if (view.kind === "hidden" || !UNSETTLED_STATES.has(view.part.state)) return view;

  const stopped = { state: "output-error", stopped: true } as const;

  return view.kind === "step"
    ? { kind: "step", part: { ...Struct.omit(view.part, "errorText"), ...stopped } }
    : { kind: "coding", part: { ...Struct.omit(view.part, "errorText"), ...stopped } };
};

const isHarnessSource = ({ type }: { type: string }) =>
  type === DYNAMIC_TOOL_PART_TYPE ||
  (type.startsWith("tool-") && !CODING_TOOL_NAMES.has(type.slice("tool-".length)));

interface HarnessViewOptions {
  readonly live: boolean;
}

export const harnessView = (source: unknown, { live }: HarnessViewOptions) =>
  Option.flatMap(
    Option.filter(Schema.decodeUnknownOption(HarnessToolPartSchema)(source), isHarnessSource),
    (part) => {
      const view =
        part.type === DYNAMIC_TOOL_PART_TYPE
          ? Option.some(step(part, toolStep(part)))
          : Option.orElse(builtinView(part, live), () => unknownView(part));

      return live || !UNSETTLED_STATES.has(part.state) ? view : Option.map(view, stoppedView);
    },
  );
