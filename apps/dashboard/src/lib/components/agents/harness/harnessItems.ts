import type { AgentToolTiming } from "@reintersect/background-jobs/ai";
import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { ItemDetailPart } from "$lib/components/agents/parts/itemDetail";
import type {
  AllParts,
  ChainPartName,
  IndexedChainPart,
  ViewChainPart,
  ViewPart,
} from "$lib/components/agents/parts/types";
import type {
  HarnessAgentAction,
  HarnessChainItemsOptions,
  HarnessItemOptions,
  HarnessStep,
  HarnessToolContext,
  HarnessToolPart,
} from "./types";
import { DYNAMIC_TOOL_PART_TYPE } from "@reintersect/database/agentTranscript";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe, Schema, Struct } from "effect";
import { isAppBuilderToolPart } from "$lib/components/agents/appBuilder/appBuilderParts";
import { isHostedRepositoryToolPart } from "$lib/components/agents/hostedRepositories/hostedRepositoryParts";
import { integrationToolKindOf } from "$lib/components/agents/integrations/integrationToolParts";
import { getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
import { codexAgentStep, sendMessageStep } from "./harnessAgentCalls";
import { applyPatchPart, fileChangePart } from "./harnessCodexFiles";
import { isItemPreview } from "./harnessCodingPart";
import { commandParts } from "./harnessCommands";
import {
  editFilePart,
  notebookEditPart,
  readFilePart,
  searchFilesPart,
  writeFilePart,
} from "./harnessFiles";
import {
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
import { planTodoPart, taskListTodoPart } from "./harnessTodos";

type Mapped = Option.Option<ReadonlyArray<ViewChainPart>>;

interface CachedParts {
  readonly timingKey: string;
  readonly mapped: Mapped;
}

interface HarnessSource {
  readonly type: string;
}

const TOOL_PART_PREFIX = "tool-";

const FILE_CHANGE_TOOL_NAME = "fileChange";

const CODEX_AGENT_ACTIONS = {
  send_input: "message",
  wait_agent: "wait",
  close_agent: "close",
  resume_agent: "resume",
} as const satisfies Record<string, HarnessAgentAction>;

const SETTLED_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const UNSETTLED_STATES: ReadonlySet<string> = new Set(["input-streaming", "input-available"]);

const OWN_CHAIN_TOOL_TYPES: ReadonlySet<string> = new Set([
  "tool-multiChoice",
  "tool-createConnection",
  "tool-SetTodos",
  "tool-AddTodo",
  "tool-MarkTodoDone",
  "tool-UpdateTodoStatus",
  "tool-TodoWrite",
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
] satisfies ReadonlyArray<ChainPartName>);

const HarnessToolPartSchema = Schema.Struct({
  type: Schema.String,
  toolCallId: Schema.String,
  toolName: Schema.optional(Schema.String),
  state: Schema.Literal(
    "input-streaming",
    "input-available",
    "approval-requested",
    "approval-responded",
    "output-available",
    "output-error",
    "output-denied",
  ),
  input: Schema.optional(Schema.Unknown),
  rawInput: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
  errorText: Schema.optional(Schema.String),
  providerExecuted: Schema.optional(Schema.Boolean),
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
  hasDetail: Schema.optional(Schema.Boolean),
});

const HIDDEN: Mapped = Option.some([]);

const settledParts = new WeakMap<object, CachedParts>();

const single = (part: Option.Option<ViewChainPart>): Mapped => Option.map(part, Array.of);

const fallbackStep = ({ part, timing }: HarnessToolContext): ReadonlyArray<ViewChainPart> => [
  harnessStepPart({ part, timing, step: toolStep(part) }),
];

const stepOf = ({ part, timing }: HarnessToolContext, step: HarnessStep): Mapped =>
  Option.some([harnessStepPart({ part, timing, step })]);

const todoPart = ({ part }: HarnessToolContext) =>
  Option.orElse(single(planTodoPart(part)), () =>
    UNSETTLED_STATES.has(part.state) ? HIDDEN : Option.none(),
  );

const builtinParts = (context: HarnessToolContext, name: string) => {
  const { part } = context;

  return Match.value(name).pipe(
    Match.when(Match.is("read", "view_image"), (): Mapped => Option.some([readFilePart(part)])),
    Match.when(Match.is("glob", "grep"), (): Mapped => Option.some([searchFilesPart(part)])),
    Match.when("write", () => single(writeFilePart(part))),
    Match.when("edit", () => single(editFilePart(part))),
    Match.when("NotebookEdit", () => single(notebookEditPart(part))),
    Match.when("apply_patch", () => single(applyPatchPart(part))),
    Match.when("bash", (): Mapped => commandParts(context)),
    Match.when("webSearch", () => stepOf(context, webSearchStep(part))),
    Match.when("WebFetch", () => stepOf(context, webPageStep(part))),
    Match.when(Match.is("Agent", "Task"), () => stepOf(context, subagentStep(part))),
    Match.when("SendMessage", () => stepOf(context, sendMessageStep(part))),
    Match.when(Match.is(...Struct.keys(CODEX_AGENT_ACTIONS)), (call) =>
      stepOf(context, codexAgentStep(part, CODEX_AGENT_ACTIONS[call])),
    ),
    Match.when("Skill", () => stepOf(context, skillStep(part))),
    Match.when("ExitPlanMode", () => stepOf(context, planStep(part))),
    Match.when("Monitor", () => stepOf(context, monitorStep(part))),
    Match.when("update_plan", () => todoPart(context)),
    Match.when(Match.is("TaskCreate", "TaskGet", "TaskUpdate", "TaskList"), () =>
      Option.orElse(single(taskListTodoPart(part)), () => HIDDEN),
    ),
    Match.option,
  );
};

const unknownToolParts = (context: HarnessToolContext): Mapped => {
  const { part } = context;

  if (OWN_CHAIN_TOOL_TYPES.has(part.type)) return Option.none();
  if (Option.isSome(integrationToolKindOf(part.type))) return Option.none();
  if (isAppBuilderToolPart(part) || isHostedRepositoryToolPart(part)) return Option.none();
  if (!(isItemPreview(part) || part.providerExecuted === true)) return Option.none();

  return Option.some(fallbackStep(context));
};

const dynamicParts = (context: HarnessToolContext): Mapped =>
  toolNameOf(context.part) === FILE_CHANGE_TOOL_NAME
    ? Option.orElse(single(fileChangePart(context.part)), () => Option.some(fallbackStep(context)))
    : Option.some(fallbackStep(context));

const mappedParts = (context: HarnessToolContext): Mapped => {
  if (context.part.type === DYNAMIC_TOOL_PART_TYPE) return dynamicParts(context);

  return Option.match(builtinParts(context, toolNameOf(context.part)), {
    onSome: (mapped) => Option.orElse(mapped, () => Option.some(fallbackStep(context))),
    onNone: () => unknownToolParts(context),
  });
};

const stoppedPart = (part: ViewChainPart): ViewChainPart => {
  if (part.type === "harness-step") {
    return UNSETTLED_STATES.has(part.state)
      ? { ...Struct.omit(part, "errorText"), state: "output-error", stopped: true }
      : part;
  }

  const codingPart = getCodingToolPart(part);

  if (codingPart === undefined || !UNSETTLED_STATES.has(codingPart.state)) return part;

  return {
    ...Struct.omit(codingPart, "errorText"),
    state: "output-error",
    stopped: true,
  } as ViewChainPart;
};

const timingKeyOf = ({ timing }: HarnessToolContext) =>
  `${timing?.startedAt ?? ""}:${timing?.finishedAt ?? ""}`;

const cachedParts = (source: HarnessSource, context: HarnessToolContext) => {
  const timingKey = timingKeyOf(context);
  const cached = settledParts.get(source);

  if (cached !== undefined && cached.timingKey === timingKey) return cached.mapped;

  const mapped = Option.map(mappedParts(context), (parts) =>
    context.stopped ? Array.map(parts, stoppedPart) : parts,
  );

  if (SETTLED_STATES.has(context.part.state)) settledParts.set(source, { timingKey, mapped });

  return mapped;
};

const isHarnessToolSource = ({ type }: HarnessSource) =>
  type === DYNAMIC_TOOL_PART_TYPE ||
  (type.startsWith(TOOL_PART_PREFIX) && getCodingToolPart({ type }) === undefined);

const ownTiming = ({ startedAt, finishedAt }: HarnessToolPart) =>
  Option.map(
    Option.fromNullable(startedAt),
    (started): AgentToolTiming => ({
      startedAt: started,
      ...(finishedAt === undefined ? {} : { finishedAt }),
    }),
  );

const timingOf = (part: HarnessToolPart, { toolTiming }: HarnessItemOptions) =>
  toolTiming?.[part.toolCallId] ?? Option.getOrUndefined(ownTiming(part));

const viewParts = (source: HarnessSource, options: HarnessItemOptions) =>
  pipe(
    Option.liftPredicate(source, isHarnessToolSource),
    Option.flatMap(Schema.decodeUnknownOption(HarnessToolPartSchema)),
    Option.flatMap((part) =>
      cachedParts(source, {
        part,
        timing: timingOf(part, options),
        stopped: !options.live && UNSETTLED_STATES.has(part.state),
      }),
    ),
  );

const itemKey = (partIndex: number, part: ViewChainPart) =>
  "toolCallId" in part ? `${partIndex}:${part.toolCallId}` : `${partIndex}`;

export const isHarnessConversation = (conversationType: ConversationType) =>
  Object.hasOwn(HARNESS_MODEL_PROVIDER, conversationType);

export const normalizeHarnessItem = (part: AllParts, options: HarnessItemOptions) =>
  Option.getOrElse(viewParts(part, options), (): ReadonlyArray<ViewPart> => [part]);

export const harnessChainItems = (
  items: ReadonlyArray<IndexedChainPart>,
  { fullParts, ...options }: HarnessChainItemsOptions,
) =>
  Array.flatMap(items, ({ part: preview, partIndex }) => {
    const source = fullParts?.get(partIndex) ?? preview;

    return Array.map(
      Option.getOrElse(viewParts(source, options), (): ReadonlyArray<ViewChainPart> => [source]),
      (part) => ({ part, partIndex, key: itemKey(partIndex, part) }),
    );
  });

export const projectHarnessDetail = (options: HarnessItemOptions) => (part: TranscriptPart) =>
  pipe(
    viewParts(part, options),
    Option.flatMap(Array.head),
    Option.getOrElse((): ItemDetailPart => part),
  );
