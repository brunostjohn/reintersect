import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import type { AgreementClear } from "@reintersect/chat-structuring/status";
import type { ResolvableCard } from "#circleChat/cards/types";
import type { SettledLoggedRow } from "#evals/structuring/replay/schema";
import type { SettledGate, SettledGateResult } from "#evals/structuring/replay/types";
import { Option } from "effect";
import { settledVerdict } from "#circleChat/cards/inference";
import { resolveCardStatus } from "#circleChat/cards/resolve";

export interface ReplayGateOptions {
  readonly row: SettledLoggedRow;
  readonly card: ResolvableCard;
  readonly cleared: Option.Option<AgreementClear>;
  readonly output: Option.Option<SettledOutput>;
  readonly gate: SettledGate;
}

export const replayGate = ({ row, card, cleared, output, gate }: ReplayGateOptions) => {
  const { agreement, verdict } = settledVerdict({
    acted: card.asks.acted,
    state: row.input.state,
    cleared,
    output,
    reactions: row.input.timedReactions,
    reactionAcceptance: gate === "reactions",
  });
  const { recorded } = resolveCardStatus({
    context: card,
    status: Option.none(),
    agreement,
    verdict,
    nowMs: row.input.ask.atMs,
  });

  return {
    anchoredProposalId: Option.getOrNull(
      Option.map(agreement, ({ candidate }) => candidate.proposalId),
    ),
    evidenceMessageIds: Option.match(agreement, {
      onNone: () => [],
      onSome: ({ candidate }) => candidate.evidenceMessageIds,
    }),
    recordedProposalId: Option.getOrNull(
      Option.map(recorded, ({ candidate }) => candidate.proposalId),
    ),
  } satisfies SettledGateResult;
};
