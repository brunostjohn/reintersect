import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { AgreementOp, CardOp, DecisionOp, PhaseOp, UpdateOp } from "./types";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { Array, Duration, HashSet, Match, Option, Order } from "effect";

export interface StatusChangePlan {
  readonly id: string;
  readonly fromPhase: StatusPhase;
  readonly toPhase: StatusPhase;
  readonly source: "machine" | "person";
  readonly actorMemberId: string | null;
  readonly why: string | null;
  readonly evidenceAt: number;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly createdAt: number;
}

export interface WaitingMember {
  readonly memberId: string;
  readonly since: number;
}

export interface CardDecision {
  readonly decisionId: string;
  readonly atMs: number;
  readonly title: string;
  readonly actorMemberId: string | null;
}

export interface CardState {
  readonly key: string;
  readonly createdAt: number;
  readonly lastMessageAt: number;
  readonly titleText: string;
  readonly titleSource: "machine" | "person";
  readonly whereStands: string | null;
  readonly phase: StatusPhase;
  readonly phaseSource: "machine" | "person";
  readonly phaseChangedAt: number;
  readonly waitingWhy: string | null;
  readonly waiting: ReadonlyArray<WaitingMember>;
  readonly agreedAt: number | null;
  readonly agreedStatement: string | null;
  readonly agreedMessageId: string | null;
  readonly agreedEvidenceMessageIds: ReadonlyArray<string>;
  readonly agreedProposalScore: number | null;
  readonly reopenedSinceAgreement: boolean;
  readonly gatedAt: number | null;
  readonly decisions: ReadonlyArray<CardDecision>;
  readonly dismissals: ReadonlyArray<{ readonly memberId: string; readonly atMs: number }>;
  readonly revision: number;
  readonly history: ReadonlyArray<StatusChangePlan>;
}

export const openCard = (key: string, createdAt: number, lastMessageAt: number): CardState => ({
  key,
  createdAt,
  lastMessageAt,
  titleText: "",
  titleSource: "machine",
  whereStands: null,
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAt: createdAt,
  waitingWhy: null,
  waiting: [],
  agreedAt: null,
  agreedStatement: null,
  agreedMessageId: null,
  agreedEvidenceMessageIds: [],
  agreedProposalScore: null,
  reopenedSinceAgreement: false,
  gatedAt: null,
  decisions: [],
  dismissals: [],
  revision: 0,
  history: [],
});

const OP_RANK: Readonly<Record<CardOp["kind"], number>> = {
  rename: 0,
  update: 0,
  decision: 1,
  phase: 1,
  agreement: 2,
  dismiss: 3,
  sweep: 4,
};

export const cardOpOrder = Order.combine(
  Order.mapInput(Order.number, (op: CardOp) => op.atMs),
  Order.mapInput(Order.number, (op: CardOp) => OP_RANK[op.kind]),
);

interface SyncWaitingOptions {
  readonly current: ReadonlyArray<WaitingMember>;
  readonly ids: ReadonlyArray<string>;
  readonly since: number;
}

const syncWaiting = ({ current, ids, since }: SyncWaitingOptions) => {
  const wanted = HashSet.fromIterable(ids);
  const kept = Array.filter(current, ({ memberId }) => HashSet.has(wanted, memberId));
  const keptIds = HashSet.fromIterable(Array.map(kept, ({ memberId }) => memberId));

  return [
    ...kept,
    ...Array.map(
      Array.filter(Array.dedupe(ids), (memberId) => !HashSet.has(keptIds, memberId)),
      (memberId) => ({ memberId, since }),
    ),
  ];
};

const sameIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && Array.every(a, (id) => b.includes(id));

const isGated = (card: CardState, op: PhaseOp) =>
  (op.toPhase === "decided" && !Array.isNonEmptyReadonlyArray(card.decisions)) ||
  (op.source === "machine" &&
    card.phaseSource === "person" &&
    op.evidenceAt <= card.phaseChangedAt);

const waitingIdsOf = (op: PhaseOp) =>
  op.toPhase === "waiting" ? Array.dedupe(op.waitingOnMemberIds) : [];

const isRepeat = (card: CardState, op: PhaseOp) =>
  op.source === "machine" &&
  card.phaseSource === "machine" &&
  card.phase === op.toPhase &&
  sameIds(
    waitingIdsOf(op),
    Array.map(card.waiting, ({ memberId }) => memberId),
  );

const agreesAnew = (card: CardState, op: PhaseOp) => {
  const returnsToAgreement =
    card.agreedAt !== null &&
    card.phase === "waiting" &&
    op.toPhase === "agreed" &&
    !card.reopenedSinceAgreement;

  return op.toPhase === "agreed" && card.phase !== "agreed" && !returnsToAgreement;
};

const CLEARED_AGREEMENT = {
  agreedStatement: null,
  agreedMessageId: null,
  agreedEvidenceMessageIds: [],
  agreedProposalScore: null,
} as const;

export const applyPhase = (card: CardState, op: PhaseOp): CardState => {
  if (isGated(card, op)) return { ...card, gatedAt: op.atMs };

  if (isRepeat(card, op)) return card;

  const waitingIds = waitingIdsOf(op);
  const anew = agreesAnew(card, op);
  const keepsAgreement = op.toPhase === "agreed" || op.toPhase === "waiting";

  return {
    ...card,
    ...(keepsAgreement ? {} : CLEARED_AGREEMENT),
    phase: op.toPhase,
    phaseSource: op.source,
    phaseChangedAt: op.atMs,
    waitingWhy: op.toPhase === "waiting" ? op.why : null,
    waiting: syncWaiting({ current: card.waiting, ids: waitingIds, since: op.evidenceAt }),
    agreedAt: anew ? op.atMs : card.agreedAt,
    reopenedSinceAgreement: !anew && (card.reopenedSinceAgreement || !keepsAgreement),
    history: Array.append(card.history, {
      id: op.changeId,
      fromPhase: card.phase,
      toPhase: op.toPhase,
      source: op.source,
      actorMemberId: op.actorMemberId,
      why: op.why,
      evidenceAt: op.evidenceAt,
      waitingOnMemberIds: waitingIds,
      createdAt: op.atMs,
    }),
  };
};

const applyUpdate = (card: CardState, op: UpdateOp) => ({
  ...card,
  revision: card.revision + 1,
  titleText: Option.getOrElse(
    Option.filter(op.titleText, (title) => title !== "" && card.titleSource === "machine"),
    () => card.titleText,
  ),
  whereStands: Option.getOrElse(op.whereStands, () => card.whereStands),
});

const applyAgreement = (card: CardState, op: AgreementOp) =>
  (card.phase === "agreed" || card.phase === "waiting") && card.gatedAt !== op.atMs
    ? {
        ...card,
        agreedStatement: op.statement,
        agreedMessageId: op.messageId,
        agreedEvidenceMessageIds: op.evidenceMessageIds,
        agreedProposalScore: op.score,
      }
    : card;

const applyDecision = (card: CardState, op: DecisionOp) => {
  const title = op.title === "" ? (card.agreedStatement ?? card.titleText) : op.title;

  return applyPhase(
    {
      ...card,
      decisions: Array.append(card.decisions, {
        decisionId: op.decisionId,
        atMs: op.atMs,
        title,
        actorMemberId: op.actorMemberId,
      }),
    },
    {
      kind: "phase",
      key: card.key,
      atMs: op.atMs,
      toPhase: "decided",
      source: "machine",
      actorMemberId: null,
      evidenceAt: op.atMs,
      why: card.agreedStatement,
      waitingOnMemberIds: [],
      changeId: `${op.decisionId}c`,
    },
  );
};

const isIdle = (card: CardState, atMs: number) =>
  atMs - card.lastMessageAt >= Duration.toMillis(QUIET_AFTER) &&
  card.phase !== "doing" &&
  card.phase !== "quiet";

export const applyCardOp = (card: CardState, op: CardOp): CardState =>
  Match.value(op).pipe(
    Match.discriminatorsExhaustive("kind")({
      phase: (phase) => applyPhase(card, phase),
      update: (update) => applyUpdate(card, update),
      agreement: (agreement) => applyAgreement(card, agreement),
      rename: ({ title }) => ({ ...card, titleText: title, titleSource: "person" as const }),
      decision: (decision) => applyDecision(card, decision),
      dismiss: ({ memberId, atMs }) => ({
        ...card,
        dismissals: Array.append(card.dismissals, { memberId, atMs }),
      }),
      sweep: ({ key, atMs, changeId }) =>
        isIdle(card, atMs)
          ? applyPhase(card, {
              kind: "phase",
              key,
              atMs,
              toPhase: "quiet",
              source: "machine",
              actorMemberId: null,
              evidenceAt: atMs,
              why: null,
              waitingOnMemberIds: [],
              changeId,
            })
          : card,
    }),
  );

export const foldCard = (card: CardState, ops: ReadonlyArray<CardOp>) =>
  Array.reduce(Array.sort(ops, cardOpOrder), card, applyCardOp);
