import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { PendingClientToolPart } from "$lib/components/agents/hooks";
import type { PartActivity, ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import removeMarkdown from "remove-markdown";
import { isPendingClientToolPart } from "$lib/components/agents/hooks";
import {
  getChainConnectedSlugs,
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
import { isChainPart } from "$lib/components/agents/messages/messageSegments";
import {
  getConnectionActivity,
  getMultiChoiceActivity,
  getMultiExecuteActivity,
  getMultiExecuteToolSlugs,
  getReasoningActivity,
  getSearchToolsActivity,
  getToolProviders,
  getWorkbenchActivity,
} from "$lib/components/agents/parts/activity";
import { getCodingToolName, getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
import {
  getCodingActivityIcon,
  getCodingActivityLabel,
} from "$lib/components/agents/parts/codingLabels";

export const getRunChainParts = (message: AgentUIMessage | undefined): IndexedChainPart[] =>
  pipe(
    message?.parts ?? [],
    Array.filterMap((part, partIndex) =>
      isChainPart(part) ? Option.some({ part, partIndex }) : Option.none(),
    ),
  );

export const getRunFacts = (message: AgentUIMessage | undefined) => {
  const parts = getRunChainParts(message);
  const toolCalls = getChainToolSlugs(parts);

  return {
    totalCalls: toolCalls.length,
    toolSlugs: toolCalls,
    connectedSlugs: getChainConnectedSlugs(parts),
    questionCount: getChainQuestionCount(parts),
  };
};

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

interface LatestActivityOptions {
  readonly message: AgentUIMessage | undefined;
  readonly entries: ToolMetadataEntry[];
  readonly metadataReady: boolean;
  readonly toolkitName?: (slug: string) => string | undefined;
}

const providersFor = (toolSlugs: string[], entries: ToolMetadataEntry[]) =>
  getToolProviders(
    toolSlugs.map((toolSlug) => ({
      toolSlug,
      metadata: entries.find((entry) => entry.toolSlug === toolSlug)?.metadata,
    })),
  );

const partActivity = (
  part: ChainPart,
  { entries, metadataReady, toolkitName }: LatestActivityOptions,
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
    case "tool-multiChoice":
      return getMultiChoiceActivity(part);
    case "tool-SearchConnectorTools":
      return getSearchToolsActivity(part);
    case "tool-ConnectorWorkbench":
      return getWorkbenchActivity(part);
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
      return { icon: { type: "dot" }, label: m.common_status_working() };
  }
};

const SETTLED_TOOL_STATES = new Set(["output-available", "output-error", "output-denied"]);

/**
 * The card reports finished steps only, so one step contributes one label instead of an
 * "…ing" line that later rewrites itself into the past tense. The live tense stays in the
 * conversation view, where watching a step run is the point.
 */
const isSettledChainPart = (part: ChainPart) =>
  part.type === "reasoning" ? part.state !== "streaming" : SETTLED_TOOL_STATES.has(part.state);

const SENTENCE_BREAK = /(?<=[.!?])\s+/u;

const firstSentence = (text: string) => text.split(SENTENCE_BREAK)[0]?.trim() ?? text;

/**
 * While a run is live the agent's own words beat a generated activity label, but only
 * while they are the newest thing it produced.
 */
export const getLatestProgressLine = (message: AgentUIMessage | undefined) => {
  const parts = message?.parts ?? [];
  const updateIndex = Array.findLastIndex(parts, isProgressUpdatePart);
  const chainIndex = Array.findLastIndex(
    parts,
    (candidate) => isChainPart(candidate) && isSettledChainPart(candidate),
  );

  if (Option.isNone(updateIndex)) return;
  if (Option.isSome(chainIndex) && chainIndex.value > updateIndex.value) return;

  const part = parts[updateIndex.value];

  return part !== undefined && isProgressUpdatePart(part)
    ? firstSentence(removeMarkdown(progressUpdateText(part)))
    : undefined;
};

export const getLatestActivity = (options: LatestActivityOptions) =>
  pipe(
    getRunChainParts(options.message),
    Array.findLast((indexed) => isSettledChainPart(indexed.part)),
    Option.map(({ part }) => partActivity(part, options)),
    Option.getOrUndefined,
  );

export const getPendingClientTool = (message: AgentUIMessage | undefined) =>
  pipe(message?.parts ?? [], Array.findFirst(isPendingClientToolPart), Option.getOrUndefined);

interface BlockedLineOptions {
  readonly part: PendingClientToolPart;
  readonly toolkitName: string | undefined;
}

export const getBlockedLine = ({ part, toolkitName }: BlockedLineOptions) => {
  switch (part.type) {
    case "tool-createConnection": {
      const slug = part.input?.toolkitSlug;

      return {
        text: m.circles_run_needs_access({ app: toolkitName ?? slug ?? m.common_labels_an_app() }),
        key: `blocked:connection:${slug ?? ""}`,
      };
    }
    case "tool-multiChoice": {
      const title = pipe(
        Array.head(part.input?.questions ?? []),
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
