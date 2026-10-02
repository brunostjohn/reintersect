import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptPendingClientTool,
  TranscriptSummary,
} from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { PartActivity, ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import type {
  ChainPart,
  IndexedChainPart,
  IndexedViewChainPart,
  ViewChainPart,
} from "$lib/components/agents/parts/types";
import { m } from "@reintersect/copy/messages";
import { foldAssistantTranscript } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema } from "effect";
import removeMarkdown from "remove-markdown";
import {
  harnessChainItems,
  isHarnessConversation,
} from "$lib/components/agents/harness/harnessItems";
import {
  getChainConnectedSlugs,
  getChainHarnessStepCount,
  getChainQuestionCount,
  getChainToolSlugs,
} from "$lib/components/agents/messages/chainFacts";
import {
  getChainDurationMs,
  getChainTickDelayMs,
} from "$lib/components/agents/messages/chainSummary";
import {
  isProgressUpdatePart,
  progressUpdateText,
} from "$lib/components/agents/messages/executeParts";
import {
  getConnectionActivity,
  getMultiExecuteActivity,
  getMultiExecuteToolSlugs,
  getReasoningActivity,
  getToolProviders,
} from "$lib/components/agents/parts/activity";
import { getChainPartActivity } from "$lib/components/agents/parts/chainPartActivity";
import { getCodingToolName, getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
import {
  getCodingActivityIcon,
  getCodingActivityLabel,
} from "$lib/components/agents/parts/codingLabels";

const RUN_CARD_HARNESS_OPTIONS = { live: true };

const viewChainParts = (
  items: IndexedChainPart[],
  conversationType: ConversationType,
): IndexedViewChainPart[] =>
  isHarnessConversation(conversationType)
    ? harnessChainItems(items, RUN_CARD_HARNESS_OPTIONS)
    : items;

const getRunChainParts = (message: AgentUIMessage, conversationType: ConversationType) =>
  viewChainParts(
    pipe(
      foldAssistantTranscript(message.parts).items,
      Array.filter(({ hidden }) => !hidden),
      Array.map(({ part, displayPart, partIndex }) => ({
        part: (displayPart ?? part) as ChainPart,
        partIndex,
      })),
    ),
    conversationType,
  );

interface RunSourceOptions {
  readonly message: AgentUIMessage | undefined;
  readonly summary: TranscriptSummary | undefined;
  readonly conversationType: ConversationType;
}

const hasStreamedParts = (message: AgentUIMessage | undefined): message is AgentUIMessage =>
  (message?.parts ?? []).length > 0;

const streamedFacts = (message: AgentUIMessage, conversationType: ConversationType) => {
  const parts = getRunChainParts(message, conversationType);
  const toolCalls = getChainToolSlugs(parts);

  return {
    totalCalls: toolCalls.length,
    toolSlugs: toolCalls,
    connectedSlugs: getChainConnectedSlugs(parts),
    questionCount: getChainQuestionCount(parts),
    subagentCount: getChainHarnessStepCount(parts, "subagent"),
    webSearchCalls: getChainHarnessStepCount(parts, "webSearch"),
  };
};

const persistedFacts = (summary: TranscriptSummary | undefined) => {
  const toolSlugs = Array.flatMap(summary?.facts.toolCalls ?? [], ({ slug, count }) =>
    Array.replicate(slug, count),
  );

  return {
    totalCalls: toolSlugs.length,
    toolSlugs,
    connectedSlugs: summary?.facts.connectedSlugs ?? [],
    questionCount: summary?.facts.questionCount ?? 0,
    subagentCount: summary?.facts.subagentCount ?? 0,
    webSearchCalls: summary?.facts.webSearchCount ?? 0,
  };
};

export const getRunFacts = ({ message, summary, conversationType }: RunSourceOptions) =>
  hasStreamedParts(message) ? streamedFacts(message, conversationType) : persistedFacts(summary);

const runAnchorMs = (message: AgentUIMessage | undefined, fallbackStartedAt: number) =>
  pipe(
    message?.parts ?? [],
    Array.findFirst((part) => part.type === "step-start"),
    Option.flatMapNullable((part) => ("startedAt" in part ? part.startedAt : undefined)),
    Option.orElse(() => Option.fromNullable(message?.metadata?.timing?.startedAt)),
    Option.getOrElse(() => fallbackStartedAt),
  );

interface RunDurationOptions {
  readonly message: AgentUIMessage | undefined;
  readonly fallbackStartedAt: number;
  readonly runningAtMs?: number;
}

export const getRunDurationMs = ({
  message,
  fallbackStartedAt,
  runningAtMs,
}: RunDurationOptions) => {
  const timing = message?.metadata?.timing;

  return getChainDurationMs({
    timing,
    startedAt: runAnchorMs(message, fallbackStartedAt),
    firstStepIndex: 0,
    lastStepIndex: Math.max(0, (timing?.steps.length ?? 1) - 1),
    runningAtMs,
  });
};

interface RunTickOptions {
  readonly message: AgentUIMessage | undefined;
  readonly fallbackStartedAt: number;
  readonly nowMs: number;
}

export const getRunTickDelayMs = ({ message, fallbackStartedAt, nowMs }: RunTickOptions) =>
  getChainTickDelayMs({
    timing: message?.metadata?.timing,
    startedAt: runAnchorMs(message, fallbackStartedAt),
    firstStepIndex: 0,
    nowMs,
  });

interface ActivityLabelOptions {
  readonly entries: ToolMetadataEntry[];
  readonly metadataReady: boolean;
  readonly toolkitName?: (slug: string) => string | undefined;
}

type StepLineOptions = ActivityLabelOptions & Pick<RunSourceOptions, "conversationType">;

type RunningLineOptions = ActivityLabelOptions & RunSourceOptions;

const providersFor = (toolSlugs: string[], entries: ToolMetadataEntry[]) =>
  getToolProviders(
    toolSlugs.map((toolSlug) => ({
      toolSlug,
      metadata: entries.find((entry) => entry.toolSlug === toolSlug)?.metadata,
    })),
  );

const partActivity = (
  part: ViewChainPart,
  { entries, metadataReady, toolkitName }: ActivityLabelOptions,
): PartActivity => {
  const codingPart = getCodingToolPart(part);

  if (codingPart) {
    return {
      icon: getCodingActivityIcon(getCodingToolName(codingPart)),
      label: getCodingActivityLabel(codingPart),
    };
  }

  switch (part.type) {
    case "reasoning":
      return getReasoningActivity(part);
    case "tool-ExecuteConnectorTools": {
      const toolSlugs = getMultiExecuteToolSlugs(part);

      return getMultiExecuteActivity({
        state: part.state,
        totalCalls: toolSlugs.length,
        providers: providersFor(toolSlugs, entries),
        metadataReady,
      });
    }
    case "tool-createConnection": {
      const slug = part.state === "input-streaming" ? undefined : part.input?.toolkitSlug;
      const name = slug === undefined ? undefined : toolkitName?.(slug);

      return getConnectionActivity(
        part,
        slug !== undefined && name !== undefined ? { slug, name } : undefined,
      );
    }
    default:
      return (
        getChainPartActivity(part) ?? { icon: { type: "dot" }, label: m.common_status_working() }
      );
  }
};

const SETTLED_TOOL_STATES = new Set(["output-available", "output-error", "output-denied"]);

/**
 * The card reports finished steps only, so one step contributes one label instead of an
 * "…ing" line that later rewrites itself into the past tense. The live tense stays in the
 * conversation view, where watching a step run is the point.
 */
const isSettledChainPart = (part: ViewChainPart) =>
  part.type === "reasoning" ? part.state !== "streaming" : SETTLED_TOOL_STATES.has(part.state);

const SENTENCE_BREAK = /(?<=[.!?])\s+/u;

const firstSentence = (text: string) => text.split(SENTENCE_BREAK)[0]?.trim() ?? text;

const progressLine = (update: string) => firstSentence(removeMarkdown(update));

const streamedProgressLine = (
  parts: AgentUIMessage["parts"],
  settled: Option.Option<IndexedViewChainPart>,
) => {
  const updateIndex = Array.findLastIndex(parts, isProgressUpdatePart);

  if (Option.isNone(updateIndex)) return;
  if (Option.isSome(settled) && settled.value.partIndex > updateIndex.value) return;

  const part = parts[updateIndex.value];

  return part !== undefined && isProgressUpdatePart(part)
    ? progressLine(progressUpdateText(part))
    : undefined;
};

const streamedLine = (
  message: AgentUIMessage,
  { conversationType, ...options }: StepLineOptions,
) => {
  const settled = pipe(
    getRunChainParts(message, conversationType),
    Array.findLast((indexed) => isSettledChainPart(indexed.part)),
  );

  return (
    streamedProgressLine(message.parts, settled) ??
    pipe(
      settled,
      Option.map(({ part }) => partActivity(part, options).label),
      Option.getOrUndefined,
    )
  );
};

const persistedProgressLine = (summary: TranscriptSummary | undefined) =>
  pipe(
    Option.fromNullable(summary?.latestProgress),
    Option.filter(({ anchor }) => anchor > (summary?.latestActivity?.partIndex ?? -1)),
    Option.map(({ update }) => progressLine(update)),
    Option.getOrUndefined,
  );

const persistedActivityLine = (
  summary: TranscriptSummary | undefined,
  { conversationType, ...options }: StepLineOptions,
) =>
  pipe(
    Option.fromNullable(summary?.latestActivity),
    Option.flatMap(({ preview, partIndex }) =>
      Array.last(viewChainParts([{ part: preview as ChainPart, partIndex }], conversationType)),
    ),
    Option.map(({ part }) => partActivity(part, options).label),
    Option.getOrUndefined,
  );

/**
 * While a run is live the agent's own words beat a generated activity label, but only
 * while they are the newest thing it produced.
 */
export const getRunningLine = ({ message, summary, ...options }: RunningLineOptions) =>
  (hasStreamedParts(message) ? streamedLine(message, options) : undefined) ??
  persistedProgressLine(summary) ??
  persistedActivityLine(summary, options);

const ConnectionInput = Schema.Struct({ toolkitSlug: Schema.String });

const QuestionsInput = Schema.Struct({
  questions: Schema.Array(Schema.Struct({ title: Schema.String })),
});

export const getPendingConnectionSlug = (tool: TranscriptPendingClientTool | undefined) =>
  pipe(
    Option.fromNullable(tool),
    Option.filter(({ type }) => type === "tool-createConnection"),
    Option.flatMap(({ input }) => Schema.decodeUnknownOption(ConnectionInput)(input)),
    Option.map(({ toolkitSlug }) => toolkitSlug),
    Option.getOrUndefined,
  );

interface BlockedLineOptions {
  readonly tool: TranscriptPendingClientTool;
  readonly toolkitName: string | undefined;
}

export const getBlockedLine = ({ tool, toolkitName }: BlockedLineOptions) => {
  switch (tool.type) {
    case "tool-createConnection": {
      const slug = getPendingConnectionSlug(tool);

      return {
        text: m.circles_run_needs_access({ app: toolkitName ?? slug ?? m.common_labels_an_app() }),
        key: `blocked:connection:${slug ?? ""}`,
      };
    }
    case "tool-multiChoice": {
      const title = pipe(
        Schema.decodeUnknownOption(QuestionsInput)(tool.input),
        Option.flatMap(({ questions }) => Array.head(questions)),
        Option.map((question) => question.title),
        Option.getOrUndefined,
      );

      return {
        text: title ?? m.circles_run_has_question(),
        key: `blocked:question:${title ?? ""}`,
      };
    }
  }
};
