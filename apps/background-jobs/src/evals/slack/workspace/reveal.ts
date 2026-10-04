import type { GroupingInput } from "@reintersect/chat-import/grouping";
import type {
  GeneratedWorkspace,
  GoldWorkspace,
  RevealOptions,
} from "#evals/slack/workspace/types";
import { Array, HashSet, Match, Option, Record } from "effect";
import {
  DEFAULT_PROBE_BUDGET,
  DEFAULT_SWEEP_PAGES,
  evidenceWindowStartMs,
  exportEvidence,
  probeEvidence,
} from "#evals/slack/workspace/evidence";
import { revealSample } from "#evals/slack/workspace/sweep";

export const HIDDEN_REVEAL: RevealOptions = {
  mode: "none",
  sweepPages: DEFAULT_SWEEP_PAGES,
  probeBudget: DEFAULT_PROBE_BUDGET,
};

interface RevealEvidenceOptions {
  readonly input: GroupingInput;
  readonly gold: GoldWorkspace;
  readonly reveal: RevealOptions;
}

export const revealEvidence = ({ input, gold, reveal }: RevealEvidenceOptions) =>
  Match.value(reveal.mode).pipe(
    Match.when("none", () => ({ input, sweep: null })),
    Match.when("export", () => {
      const windowStartMs = evidenceWindowStartMs(input);

      return {
        input: {
          ...input,
          channels: Array.map(input.channels, (channel) =>
            Option.match(Record.get(gold, channel.sourceChannelId), {
              onNone: () => channel,
              onSome: (channelGold) => ({
                ...channel,
                ...exportEvidence(channelGold, windowStartMs),
              }),
            }),
          ),
        },
        sweep: null,
      };
    }),
    Match.when("sample", () =>
      revealSample({
        input,
        gold,
        sweepPages: reveal.sweepPages,
        probeBudget: reveal.probeBudget,
      }),
    ),
    Match.exhaustive,
  );

export const revealProbe = (
  workspace: GeneratedWorkspace,
  channelIds: Iterable<string>,
): GeneratedWorkspace => {
  const probed = HashSet.fromIterable(channelIds);
  const windowStartMs = evidenceWindowStartMs(workspace.input);

  return {
    ...workspace,
    input: {
      ...workspace.input,
      channels: Array.map(workspace.input.channels, (channel) =>
        Option.match(
          Option.filter(Record.get(workspace.gold, channel.sourceChannelId), () =>
            HashSet.has(probed, channel.sourceChannelId),
          ),
          {
            onNone: () => channel,
            onSome: (gold) => ({
              ...channel,
              ...probeEvidence(gold, windowStartMs),
              activeDaysInWindow: channel.activeDaysInWindow,
            }),
          },
        ),
      ),
    },
  };
};
