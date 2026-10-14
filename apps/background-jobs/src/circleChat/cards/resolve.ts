import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
} from "@reintersect/chat-structuring/contract";
import type {
  InferenceEvidence,
  MessageEvidence,
  ReactionEvidence,
  StatusChange,
  StatusState,
} from "@reintersect/chat-structuring/status";
import type { ConfirmedAgreement, InferredStatus } from "#circleChat/cards/inference";
import type { ResolvableCard } from "#circleChat/cards/types";
import {
  byEvidenceTime,
  foldStatusEvidence,
  keptAgreementAtMs,
  messageEvidence,
} from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { inferStatus } from "#circleChat/cards/inference";
import { statusStateOf } from "#circleChat/cards/status";

const citedAtMs = (
  messages: Array.NonEmptyReadonlyArray<ChatMessage>,
  ids: ReadonlyArray<string>,
) =>
  Date.parse(
    Option.getOrElse(
      Array.findLast(messages, ({ id }) => Array.contains(ids, id)),
      () => Array.lastNonEmpty(messages),
    ).createdAt,
  );

export interface InferenceEvidenceOptions {
  readonly inferred: InferredStatus;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly atMs: number;
}

export const inferenceEvidence = ({
  inferred,
  messages,
  atMs,
}: InferenceEvidenceOptions): InferenceEvidence => ({
  _tag: "Inference",
  atMs,
  evidenceAtMs: citedAtMs(messages, inferred.evidenceMessageIds),
  phase: inferred.phase,
  waitingOn: inferred.waitingOn,
  waitingOnRoom: inferred.waitingOnRoom,
  evidenceMessageIds: inferred.evidenceMessageIds,
  confidence: inferred.confidence,
});

interface CarriedRoomOptions {
  readonly room: boolean;
  readonly carried: StatusState;
  readonly heard: ReadonlyArray<MessageEvidence | ReactionEvidence>;
  readonly askers: ReadonlyArray<string>;
}

const carriedRoomOf = ({ carried, heard, askers, room }: CarriedRoomOptions) => {
  if (!room || carried.phase !== "waiting" || carried.waitingOn.length > 0) return "none";

  const fromOthers = Array.some(
    heard,
    (evidence) =>
      !Array.contains(askers, evidence._tag === "Message" ? evidence.authorId : evidence.actorId),
  );

  return fromOthers ? "heard" : "held";
};

export interface ResolveCardStatusOptions {
  readonly context: ResolvableCard;
  readonly status: Option.Option<StatusOutput>;
  readonly agreement: Option.Option<ConfirmedAgreement>;
  readonly verdict: Option.Option<SettledOutput>;
  readonly nowMs: number;
}

export const resolveCardStatus = ({
  context,
  status,
  agreement,
  verdict,
  nowMs,
}: ResolveCardStatusOptions) => {
  const { state, asks, messages, reactions, statusSet, heardSinceMs } = context;
  const keptAgreedAtMs = keptAgreementAtMs({
    acted: asks.acted,
    state,
    cleared: context.agreementCleared,
    verdict,
  });
  const initial = { ...statusStateOf(state), agreed: Option.isSome(keptAgreedAtMs) };
  const fresh = Array.filter(
    asks.acted,
    ({ message }) => Date.parse(message.createdAt) > heardSinceMs,
  );
  const heard = Array.sort(
    [
      ...Array.map(fresh, messageEvidence),
      ...Array.filter(reactions, ({ atMs }) => atMs > heardSinceMs),
    ],
    byEvidenceTime,
  );
  const carried = foldStatusEvidence(initial, heard).state;
  const inferred = inferStatus({
    waiting: asks,
    status,
    statusSet,
    agreement,
    keptAgreedAtMs,
    carried: carried.waitingOn,
    carriedRoom: carriedRoomOf({
      room: state.waitingOnRoom,
      carried,
      heard,
      askers: Array.map(asks.roomAsks, ({ askedBy }) => askedBy),
    }),
  });
  const evidenceMessageIds = Option.match(inferred, {
    onNone: (): ReadonlyArray<string> => [],
    onSome: (value) => value.evidenceMessageIds,
  });
  const inference = Option.map(inferred, (value) =>
    inferenceEvidence({ inferred: value, messages, atMs: nowMs }),
  );
  const folded = foldStatusEvidence(
    initial,
    Array.sort([...heard, ...Option.toArray(inference)], byEvidenceTime),
  ).change;
  const finalPhase = Option.match(folded, { onNone: () => state.phase, onSome: ({ to }) => to });
  const recorded = Option.filter(
    agreement,
    ({ candidate }) =>
      candidate.proposalId !== state.agreedMessageId &&
      (finalPhase === "agreed" || finalPhase === "waiting"),
  );
  const change = Option.orElse(folded, () =>
    Option.map(
      Option.filter(inference, () => Option.isSome(recorded) && state.phase === "agreed"),
      (cause): StatusChange => ({
        from: "agreed",
        to: "agreed",
        waitingOn: [],
        setBy: "machine",
        cause,
      }),
    ),
  );

  const whyMessage = Option.orElse(
    Array.findFirst(messages, ({ id }) => Array.contains(evidenceMessageIds, id)),
    () => Option.map(Array.last(fresh), ({ message }) => message),
  );

  return {
    change,
    inferred,
    recorded,
    evidenceMessageIds: Array.dedupe([
      ...evidenceMessageIds,
      ...Option.toArray(Option.map(whyMessage, ({ id }) => id)),
    ]),
    circleStatusId: Option.flatMap(inferred, (value) =>
      Option.filter(value.circleStatusId, () =>
        Option.exists(change, ({ to }) => to === value.phase),
      ),
    ),
    whyMessage,
  };
};

export type ResolvedCardStatus = ReturnType<typeof resolveCardStatus>;
