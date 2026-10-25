import type { StatusChange, StatusEvidence } from "@reintersect/chat-structuring/status";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { ResolvedCardStatus } from "#circleChat/cards/resolve";
import type { CardState } from "#circleChat/cards/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { whyText } from "#circleChat/cards/status";

export interface OpenExternalWait {
  readonly id: string;
  readonly personId: string;
  readonly name: string;
  readonly why: string;
  readonly sinceMs: number;
}

export const loadOpenExternalWaits = Effect.fn("circleChat.cards.externalWaits")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.conversationExternalWait.findMany({
    where: { postId, resolvedAt: null },
    orderBy: [{ since: "asc" }, { id: "asc" }],
    select: {
      id: true,
      personId: true,
      why: true,
      since: true,
      person: { select: { name: true } },
    },
  });

  return Array.map(
    rows,
    ({ id, personId, why, since, person }): OpenExternalWait => ({
      id,
      personId,
      name: person.name,
      why,
      sinceMs: since.getTime(),
    }),
  );
});

export type ExternalWaitState = Pick<
  CardState,
  "phase" | "phaseSource" | "waitingOn" | "waitingOnRoom"
>;

export const isExternalWaiting = (state: ExternalWaitState) =>
  state.phase === "waiting" && state.waitingOn.length === 0 && !state.waitingOnRoom;

export const externalWaitWhy = (waits: ReadonlyArray<OpenExternalWait>) =>
  Option.flatMap(Array.head(waits), ({ name, why }) => whyText(`${name}: ${why}`));

const settles = (phase: ConversationPhase) => phase === "discussing" || phase === "agreed";

const inference = (
  phase: "waiting" | "discussing" | "agreed",
  atMs: number,
  evidenceAtMs: number,
) =>
  ({
    _tag: "Inference",
    atMs,
    evidenceAtMs,
    source: "chat",
    phase,
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 1,
  }) satisfies StatusEvidence;

export interface HoldForExternalWaitsOptions {
  readonly change: Option.Option<StatusChange>;
  readonly state: ExternalWaitState;
  readonly waits: ReadonlyArray<OpenExternalWait>;
  readonly agreed: boolean;
  readonly nowMs: number;
}

export interface HeldChange {
  readonly change: Option.Option<StatusChange>;
  readonly external: boolean;
}

export const holdForExternalWaits = ({
  change,
  state,
  waits,
  agreed,
  nowMs,
}: HoldForExternalWaitsOptions): HeldChange => {
  const to = Option.match(change, { onNone: () => state.phase, onSome: (next) => next.to });

  if (Array.isNonEmptyReadonlyArray(waits)) {
    if (!settles(to)) return { change, external: false };
    if (isExternalWaiting(state)) return { change: Option.none(), external: false };

    return {
      change: Option.some({
        from: state.phase,
        to: "waiting",
        waitingOn: [],
        setBy: "machine",
        cause: inference("waiting", nowMs, Array.lastNonEmpty(waits).sinceMs),
      }),
      external: true,
    };
  }

  const leaves =
    Option.isNone(change) && isExternalWaiting(state) && state.phaseSource === "machine";

  if (!leaves) return { change, external: false };

  const back = agreed ? "agreed" : "discussing";

  return {
    change: Option.some({
      from: state.phase,
      to: back,
      waitingOn: [],
      setBy: "machine",
      cause: inference(back, nowMs, nowMs),
    }),
    external: false,
  };
};

export interface HeldCardStatus extends ResolvedCardStatus {
  readonly external: boolean;
  readonly externalWhy: Option.Option<string>;
}

export interface HoldResolvedOptions {
  readonly resolved: ResolvedCardStatus;
  readonly state: ExternalWaitState;
  readonly waits: ReadonlyArray<OpenExternalWait>;
  readonly agreed: boolean;
  readonly nowMs: number;
}

export const holdResolvedForExternalWaits = ({
  resolved,
  ...options
}: HoldResolvedOptions): HeldCardStatus => {
  const held = holdForExternalWaits({ ...options, change: resolved.change });

  if (held.change === resolved.change) {
    return { ...resolved, external: false, externalWhy: Option.none() };
  }

  return {
    ...resolved,
    change: held.change,
    inferred: Option.none(),
    circleStatusId: Option.none(),
    whyMessage: held.external ? Option.none() : resolved.whyMessage,
    external: held.external,
    externalWhy: held.external ? externalWaitWhy(options.waits) : Option.none(),
  };
};
