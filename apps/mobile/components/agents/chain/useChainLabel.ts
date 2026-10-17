import type { TurnSegment } from "@/lib/agents/types";
import type { ChainRecord } from "./chainFacts";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { liveChainFacts, mergeChainFacts, toolSlugList } from "./chainFacts";
import { chainSummarySentence, formatWorkingLabel } from "./chainSentence";
import { useChainClock } from "./useChainClock";
import { useChainToolUsage } from "./useChainToolUsage";

interface ChainLabelOptions {
  readonly segment: TurnSegment;
  readonly record: ChainRecord | undefined;
  readonly active: boolean;
  readonly startedAt: number | undefined;
}

export const useChainLabel = ({ segment, record, active, startedAt }: ChainLabelOptions) => {
  const live = liveChainFacts(
    Array.filterMap(segment.items, ({ local, part }) =>
      local ? Option.some(part) : Option.none(),
    ),
  );
  const facts = record === undefined ? live : mergeChainFacts(record, live);
  const usage = useChainToolUsage({
    toolSlugs: toolSlugList(facts),
    connectedSlugs: facts.connectedSlugs,
    enabled: !active,
  });
  const elapsedMs = useChainClock({ running: active, startedAt, recordedMs: record?.durationMs });

  if (active) return formatWorkingLabel(elapsedMs);
  return chainSummarySentence(
    {
      durationMs: elapsedMs,
      usedApps: usage.usedApps,
      totalCalls: usage.totalCalls,
      webSearchCalls: facts.webSearchCount + usage.webSearchCalls,
      connectedApps: usage.connectedApps,
      questionCount: facts.questionCount,
      subagentCount: facts.subagentCount,
    },
    m.mobile_agents_chain_worked(),
  );
};
