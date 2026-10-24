import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreedProposal,
  StatusChange,
} from "@reintersect/chat-structuring/status";
import type { RecordedFields, SimulatedCard } from "#evals/structuring/status/types";
import { Array, Option } from "effect";

export const holdsAgreement = (phase: StatusPhase) => phase === "agreed" || phase === "waiting";

export const fieldsOf = ({ candidate }: AgreedProposal): RecordedFields => ({
  agreedMessageId: candidate.proposalId,
  evidenceMessageIds: candidate.evidenceMessageIds,
});

interface RecordOptions {
  readonly card: SimulatedCard;
  readonly agreement: Option.Option<RecordedFields>;
}

export const recordAgreement = ({ card, agreement }: RecordOptions) =>
  Option.match(
    Option.filter(agreement, () => holdsAgreement(card.state.phase)),
    {
      onNone: () => card,
      onSome: ({ agreedMessageId, evidenceMessageIds }): SimulatedCard => ({
        ...card,
        state: { ...card.state, agreedMessageId },
        agreedEvidenceMessageIds: evidenceMessageIds,
      }),
    },
  );

interface WriteOptions {
  readonly card: SimulatedCard;
  readonly change: StatusChange;
  readonly evidenceAtMs: number;
  readonly atMs: number;
  readonly agreement: Option.Option<RecordedFields>;
  readonly acted: ReadonlyArray<ActedMessage>;
}

const returnsToAgreement = ({ card, change, acted }: WriteOptions) =>
  Option.exists(Option.fromNullable(card.state.agreedAtMs), (agreedAtMs) => {
    const backing = [
      ...Option.toArray(Option.fromNullable(card.state.agreedMessageId)),
      ...card.agreedEvidenceMessageIds,
    ];

    return (
      change.from === "waiting" &&
      change.to === "agreed" &&
      !Option.exists(card.cleared, ({ atMs }) => atMs >= agreedAtMs) &&
      !Array.some(
        acted,
        ({ message }) =>
          Array.contains(backing, message.id) && Date.parse(message.createdAt) > agreedAtMs,
      )
    );
  });

export const writeChange = (options: WriteOptions) => {
  const { card, change, evidenceAtMs, atMs, agreement } = options;
  const gated =
    change.setBy === "machine" &&
    card.state.phaseSource === "person" &&
    evidenceAtMs <= card.state.phaseChangedAtMs;

  if (gated) return card;

  const agreesAnew =
    change.to === "agreed" &&
    (Option.isSome(agreement) || (change.from !== "agreed" && !returnsToAgreement(options)));
  const keeps = holdsAgreement(change.to);
  const written: SimulatedCard = {
    ...card,
    state: {
      ...card.state,
      phase: change.to,
      phaseSource: change.setBy,
      phaseChangedAtMs: atMs,
      waitingOn: change.to === "waiting" ? change.waitingOn : [],
      waitingOnRoom:
        change.to === "waiting" && change.waitingOn.length === 0 && change.setBy === "machine",
      decided: card.state.decided || change.to === "decided",
      agreedAtMs: agreesAnew ? atMs : card.state.agreedAtMs,
      agreedMessageId: keeps ? card.state.agreedMessageId : null,
    },
    agreedEvidenceMessageIds: keeps ? card.agreedEvidenceMessageIds : [],
    cleared: keeps ? card.cleared : Option.some({ atMs, evidenceAtMs }),
    heardSinceMs: Math.min(atMs, evidenceAtMs),
    doingEntry:
      change.to === "doing" && change.from !== "doing"
        ? Option.some({ from: change.from, cause: change.cause })
        : card.doingEntry,
  };

  return recordAgreement({ card: written, agreement });
};
