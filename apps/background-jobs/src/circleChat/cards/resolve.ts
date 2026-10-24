import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type {
  AgreedProposal,
  InferenceEvidence,
  StatusChange,
  StatusState,
} from "@reintersect/chat-structuring/status";
import type { InferredStatus } from "#circleChat/cards/inference";
import type { ResolvableCard } from "#circleChat/cards/types";
import {
  byEvidenceTime,
  closesFulfilledRequest,
  DEFAULT_STATUS_SET,
  foldStatusEvidence,
  isChatWorkPhase,
  keptAgreementAtMs,
  messageEvidence,
  phaseOfStatus,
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
  source: "chat",
  phase: inferred.phase,
  waitingOn: inferred.waitingOn,
  waitingOnRoom: inferred.waitingOnRoom,
  evidenceMessageIds: inferred.evidenceMessageIds,
  confidence: inferred.confidence,
});

const isLoopStatus = (statusId: string) =>
  Array.some(DEFAULT_STATUS_SET.statuses, ({ id }) => id === statusId);

interface ChatWorkStatusOptions {
  readonly status: Option.Option<StatusOutput>;
  readonly statusSet: StatusSet;
}

const chatWorkStatus = ({ status, statusSet }: ChatWorkStatusOptions) =>
  Option.flatMap(status, (output) =>
    Option.map(
      Option.filter(phaseOfStatus(statusSet, output.statusId), isChatWorkPhase),
      (phase): InferredStatus => ({
        phase,
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: output.evidenceMessageIds,
        confidence: output.confidence,
        inferredBy: "status",
        circleStatusId: Option.filter(Option.some(output.statusId), (id) => !isLoopStatus(id)),
      }),
    ),
  );

interface CarriedRoomOptions {
  readonly room: boolean;
  readonly carried: StatusState;
  readonly heardFrom: ReadonlyArray<string>;
  readonly askers: ReadonlyArray<string>;
}

const carriedRoomOf = ({ carried, heardFrom, askers, room }: CarriedRoomOptions) => {
  if (!room || carried.phase !== "waiting" || carried.waitingOn.length > 0) return "none";

  return Array.some(heardFrom, (id) => !Array.contains(askers, id)) ? "heard" : "held";
};

export interface ResolveCardStatusOptions {
  readonly context: ResolvableCard;
  readonly status: Option.Option<StatusOutput>;
  readonly agreement: Option.Option<AgreedProposal>;
  readonly verdict: Option.Option<SettledOutput>;
  readonly nowMs: number;
  readonly saidInChat?: boolean;
  readonly closingReplies?: Option.Option<ReadonlyArray<string>>;
}

export const resolveCardStatus = ({
  context,
  status: answered,
  agreement,
  verdict,
  nowMs,
  saidInChat = false,
  closingReplies = Option.none(),
}: ResolveCardStatusOptions) => {
  const { state, asks, messages, reactions, statusSet, heardSinceMs } = context;
  const status = Option.filter(answered, (output) =>
    Option.match(closingReplies, {
      onNone: () => true,
      onSome: (replyIds) =>
        closesFulfilledRequest({ output, statusSet, acted: asks.acted, replyIds }),
    }),
  );
  const keptAgreedAtMs = keptAgreementAtMs({
    acted: asks.acted,
    state,
    cleared: context.agreementCleared,
    verdict,
  });
  const initial = {
    ...statusStateOf(state),
    agreed: Option.isSome(keptAgreedAtMs),
    saidInChat,
  };
  const fresh = Array.filter(
    asks.acted,
    ({ message }) => Date.parse(message.createdAt) > heardSinceMs,
  );
  const freshReactions = Array.filter(reactions, ({ atMs }) => atMs > heardSinceMs);
  const heard = Array.sort(
    [...Array.map(fresh, messageEvidence), ...freshReactions],
    byEvidenceTime,
  );
  const carried = foldStatusEvidence(initial, heard).state;
  const inferred = Option.orElse(chatWorkStatus({ status, statusSet }), () =>
    inferStatus({
      waiting: asks,
      status,
      statusSet,
      agreement,
      keptAgreedAtMs,
      carried: carried.waitingOn,
      carriedRoom: carriedRoomOf({
        room: state.waitingOnRoom,
        carried,
        heardFrom: [
          ...Array.filterMap(fresh, ({ message }) =>
            Option.liftPredicate(message.authorId, () => message.authorKind !== "app"),
          ),
          ...Array.map(freshReactions, ({ actorId }) => actorId),
        ],
        askers: Array.map(asks.roomAsks, ({ askedBy }) => askedBy),
      }),
    }),
  );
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
    statusDropped: Option.isSome(answered) && Option.isNone(status),
  };
};

export type ResolvedCardStatus = ReturnType<typeof resolveCardStatus>;
