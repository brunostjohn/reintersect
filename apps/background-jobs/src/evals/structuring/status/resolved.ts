import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
} from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { TimedReaction } from "@reintersect/chat-structuring/status";
import {
  actOver,
  agreementSignals,
  DEFAULT_STATUS_SET,
  latestAgreement,
  latestExplicitAgreement,
} from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { settledProblems, statusProblems } from "#circleChat/cards/gates";
import { statusEvidenceAt } from "#evals/structuring/status/rules";
import { simulateCard } from "#evals/structuring/status/stateful";

export const plansSettled = (
  messages: ReadonlyArray<ChatMessage>,
  reactions: ReadonlyArray<TimedReaction>,
) => {
  const acted = actOver(messages);

  return (
    Option.isSome(latestAgreement(acted)) ||
    Option.isSome(latestExplicitAgreement(acted)) ||
    Array.isNonEmptyReadonlyArray(agreementSignals({ acted, reactions }))
  );
};

export interface SnapshotOutputs {
  readonly atMs: number;
  readonly status: Option.Option<StatusOutput>;
  readonly settled: Option.Option<SettledOutput>;
}

export interface ResolvedConversationOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly snapshots: ReadonlyArray<SnapshotOutputs>;
}

export const resolvedConversation = ({
  script,
  conversation,
  snapshots,
}: ResolvedConversationOptions) => {
  const byTime = new Map(Array.map(snapshots, (snapshot) => [snapshot.atMs, snapshot] as const));
  const times = Array.map(snapshots, ({ atMs }) => atMs);

  return simulateCard({
    script,
    conversation,
    evidence: statusEvidenceAt({
      script,
      conversation,
      atMs: Array.reduce(times, 0, (latest, atMs) => Math.max(latest, atMs)),
    }),
    refreshes: times,
    readings: times,
    outputsAt: ({ atMs, window }) => {
      const snapshot = Option.fromNullable(byTime.get(atMs));

      return {
        status: Option.filter(
          Option.flatMap(snapshot, ({ status }) => status),
          (output) =>
            !Array.isNonEmptyReadonlyArray(
              statusProblems({ statusSet: DEFAULT_STATUS_SET, messages: window })(output),
            ),
        ),
        settled: () =>
          Option.filter(
            Option.flatMap(snapshot, ({ settled }) => settled),
            (output) => !Array.isNonEmptyReadonlyArray(settledProblems(window)(output)),
          ),
      };
    },
  });
};
