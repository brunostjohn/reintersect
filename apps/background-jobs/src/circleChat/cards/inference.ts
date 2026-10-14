import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreedCandidate,
  AgreementStateOptions,
  InferablePhase,
  SettledAsk,
  WaitingEvidence,
} from "@reintersect/chat-structuring/status";
import type { ActedAsks, CarriedRoom, InferredBy } from "#circleChat/cards/types";
import {
  agreementReachedAtMs,
  anchoredAgreement,
  citedWaitingSince,
  DEFAULT_STATUS_SET,
  phaseOfStatus,
} from "@reintersect/chat-structuring/status";
import { Array, Option, pipe } from "effect";

const createdAtMsOf = (acted: ReadonlyArray<ActedMessage>, messageId: string) =>
  Option.map(
    Array.findFirst(acted, ({ message }) => message.id === messageId),
    ({ message }) => Date.parse(message.createdAt),
  );

export interface ConfirmedAgreement {
  readonly candidate: AgreedCandidate;
  readonly output: SettledOutput;
}

export interface SettledRun {
  readonly ask: SettledAsk;
  readonly output: Option.Option<SettledOutput>;
}

export interface SettledVerdictOptions extends AgreementStateOptions {
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly settled: Option.Option<SettledRun>;
}

export const settledVerdict = ({ settled, messages, ...options }: SettledVerdictOptions) => ({
  verdict: Option.flatMap(settled, ({ output }) => output),
  agreement: Option.flatMap(settled, ({ ask, output }) =>
    Option.flatMap(
      Option.filter(output, ({ agreed }) => agreed),
      (confirmed) =>
        Option.map(
          anchoredAgreement({ ...options, messages, ask, output: confirmed }),
          (anchor): ConfirmedAgreement => ({ candidate: anchor, output: confirmed }),
        ),
    ),
  ),
});

export interface InferStatusOptions {
  readonly waiting: ActedAsks;
  readonly status: Option.Option<StatusOutput>;
  readonly statusSet: StatusSet;
  readonly agreement: Option.Option<ConfirmedAgreement>;
  readonly keptAgreedAtMs: Option.Option<number>;
  readonly carried: ReadonlyArray<string>;
  readonly carriedRoom: CarriedRoom;
}

const waitingOutput = ({ status, statusSet }: Pick<InferStatusOptions, "status" | "statusSet">) =>
  Option.filter(status, ({ statusId }) =>
    Option.contains(phaseOfStatus(statusSet, statusId), "waiting"),
  );

const newerThan = (acted: ReadonlyArray<ActedMessage>, sinceMs: number) => (messageId: string) =>
  Option.exists(createdAtMsOf(acted, messageId), (atMs) => atMs > sinceMs);

interface RoomPick {
  readonly messageId: string;
  readonly byRules: boolean;
}

const roomSince = (options: InferStatusOptions, sinceMs: number) => {
  const { waiting, status, carriedRoom } = options;
  const newer = newerThan(waiting.acted, sinceMs);
  const cited = pipe(
    waitingOutput(options),
    Option.filter(({ waitingOnRoom }) => waitingOnRoom),
    Option.match({
      onNone: (): ReadonlyArray<string> => [],
      onSome: ({ evidenceMessageIds }) => evidenceMessageIds,
    }),
  );
  const keepsCarried = Option.isNone(status) && carriedRoom === "held";

  return Array.filterMap(waiting.roomAsks, ({ messageId, cued }) =>
    Option.liftPredicate(
      { messageId, byRules: cued || keepsCarried } satisfies RoomPick,
      ({ byRules }) => (byRules || Array.contains(cited, messageId)) && newer(messageId),
    ),
  );
};

const asksSince = (options: InferStatusOptions, sinceMs: number) => {
  const { waiting } = options;
  const newer = newerThan(waiting.acted, sinceMs);
  const cited = Option.match(waitingOutput(options), {
    onNone: (): ReadonlyArray<WaitingEvidence> => [],
    onSome: ({ waitingOn, evidenceMessageIds }) =>
      citedWaitingSince({ acted: waiting.acted, waitingOn, evidenceMessageIds, sinceMs }),
  });
  const ruled = Array.filterMap(waiting.evidence, ({ personId, messageIds }) =>
    Array.match(Array.filter(messageIds, newer), {
      onEmpty: () => Option.none(),
      onNonEmpty: (newerIds) => Option.some({ personId, messageIds: newerIds }),
    }),
  );
  const open = [...ruled, ...cited];

  return {
    waitingOn: Array.dedupe(Array.map(open, ({ personId }) => personId)),
    evidenceMessageIds: Array.dedupe(Array.flatMap(open, ({ messageIds }) => messageIds)),
    byRules: Array.map(ruled, ({ personId }) => personId),
  };
};

interface HeldAgreement {
  readonly sinceMs: number;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly confidence: number;
}

const heldAgreement = ({ waiting, agreement, keptAgreedAtMs }: InferStatusOptions) =>
  Option.orElse(
    Option.map(
      agreement,
      ({ candidate, output }): HeldAgreement => ({
        sinceMs: agreementReachedAtMs(waiting.acted, candidate),
        evidenceMessageIds: output.evidenceMessageIds,
        confidence: output.confidence,
      }),
    ),
    () =>
      Option.map(
        keptAgreedAtMs,
        (sinceMs): HeldAgreement => ({ sinceMs, evidenceMessageIds: [], confidence: 1 }),
      ),
  );

export interface InferredStatus {
  readonly phase: InferablePhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly waitingOnRoom: boolean;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly confidence: number;
  readonly inferredBy: InferredBy;
  readonly circleStatusId: Option.Option<string>;
}

interface OpenWaits {
  readonly waitingOn: ReadonlyArray<string>;
  readonly peopleBy: InferredBy;
  readonly room: ReadonlyArray<RoomPick>;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

type InferredWait = Omit<InferredStatus, "circleStatusId">;

const waitingStatus = (open: OpenWaits, confidence: number) => {
  const { waitingOn, peopleBy, room, evidenceMessageIds } = open;

  if (Array.isNonEmptyReadonlyArray(waitingOn)) {
    return Option.some<InferredWait>({
      phase: "waiting",
      waitingOn,
      waitingOnRoom: false,
      evidenceMessageIds,
      confidence,
      inferredBy: peopleBy,
    });
  }

  return Option.map(
    Option.liftPredicate(room, Array.isNonEmptyReadonlyArray),
    (asks): InferredWait => ({
      phase: "waiting",
      waitingOn: [],
      waitingOnRoom: true,
      evidenceMessageIds: Array.map(asks, ({ messageId }) => messageId),
      confidence,
      inferredBy: Array.some(asks, ({ byRules }) => byRules) ? "rules" : "status",
    }),
  );
};

const isLoopStatus = (statusId: string) =>
  Array.some(DEFAULT_STATUS_SET.statuses, ({ id }) => id === statusId);

const withCircleStatus = (
  inferred: InferredWait,
  { status, statusSet }: Pick<InferStatusOptions, "status" | "statusSet">,
): InferredStatus => ({
  ...inferred,
  circleStatusId: Option.filter(
    Option.map(status, ({ statusId }) => statusId),
    (statusId) =>
      !isLoopStatus(statusId) &&
      Option.contains(phaseOfStatus(statusSet, statusId), inferred.phase),
  ),
});

export const inferStatus = (options: InferStatusOptions): Option.Option<InferredStatus> => {
  const { waiting, status, statusSet, carried, carriedRoom } = options;
  const modelPhase = Option.flatMap(status, ({ statusId }) => phaseOfStatus(statusSet, statusId));
  const confidence = Option.getOrElse(
    Option.map(status, (output) => output.confidence),
    () => 1,
  );
  const held = heldAgreement(options);

  if (Option.isSome(held)) {
    const { sinceMs } = held.value;
    const asked = asksSince(options, sinceMs);
    const open: OpenWaits = {
      ...asked,
      peopleBy: Array.every(asked.waitingOn, (personId) => Array.contains(asked.byRules, personId))
        ? "rules"
        : "status",
      room: roomSince(options, sinceMs),
    };

    return Option.some(
      withCircleStatus(
        Option.getOrElse(
          waitingStatus(open, confidence),
          (): InferredWait => ({
            phase: "agreed",
            waitingOn: [],
            waitingOnRoom: false,
            evidenceMessageIds: held.value.evidenceMessageIds,
            confidence: held.value.confidence,
            inferredBy: Option.isSome(options.agreement) ? "settled" : "rules",
          }),
        ),
        options,
      ),
    );
  }

  const waitingOn = Array.dedupe([
    ...waiting.waitingOn,
    ...Option.match(status, {
      onNone: () => carried,
      onSome: (output) => (Option.contains(modelPhase, "waiting") ? output.waitingOn : []),
    }),
  ]);
  const evidenceMessageIds = Array.dedupe([
    ...Array.flatMap(waiting.evidence, ({ messageIds }) => messageIds),
    ...Option.getOrElse(
      Option.map(status, (output) => output.evidenceMessageIds),
      () => [],
    ),
  ]);

  const modelPeople =
    Option.isSome(status) &&
    !Array.every(waitingOn, (personId) => Array.contains(waiting.waitingOn, personId));
  const open = waitingStatus(
    {
      waitingOn,
      peopleBy: modelPeople ? "status" : "rules",
      room: roomSince(options, Number.NEGATIVE_INFINITY),
      evidenceMessageIds,
    },
    confidence,
  );

  if (Option.isNone(status) && Option.isNone(open) && carriedRoom === "none") {
    return Option.none();
  }

  return Option.some(
    withCircleStatus(
      Option.getOrElse(
        open,
        (): InferredWait => ({
          phase: "discussing",
          waitingOn: [],
          waitingOnRoom: false,
          evidenceMessageIds,
          confidence,
          inferredBy: Option.isSome(status) ? "status" : "rules",
        }),
      ),
      { status, statusSet },
    ),
  );
};
