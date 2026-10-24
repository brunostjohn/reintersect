import type {
  ConversationChangeSource,
  ConversationPhase,
  ConversationStatusCause,
  StatusCardTask,
} from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ENGAGED_PHASES } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException } from "#effect/errors";
import { syncWaitingOn } from "#mutations/circleChat/participants";

interface ResolveCircleStatusOptions {
  readonly teamId: string;
  readonly phase: ConversationPhase;
  readonly requested: string | null | undefined;
  readonly current: string | null;
}

const resolveCircleStatusId = Effect.fn("circleChat.resolveCircleStatusId.client")(function* ({
  teamId,
  phase,
  requested,
  current,
}: ResolveCircleStatusOptions) {
  const tx = yield* TransactionService;

  if (requested === null) return null;

  if (requested === undefined) {
    const currentStatus = yield* Effect.transposeMapOption(Option.fromNullable(current), (id) =>
      tx.run(builder.circleStatus.where("id", "=", id).one()),
    );

    return Option.flatMap(currentStatus, Option.fromNullable).pipe(
      Option.filter((row) => row.phase === phase),
      Option.match({ onNone: () => null, onSome: (row) => row.id }),
    );
  }

  const status = yield* tx
    .run(
      builder.circleStatus
        .where("id", "=", requested)
        .where("teamId", "=", teamId)
        .where("state", "=", "active")
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  if (status.phase !== phase) {
    return yield* new InvalidArgumentException({
      message: "That status belongs to a different phase",
      argumentName: "circleStatusId",
    });
  }

  return status.id;
});

const clearAgreedDismissals = Effect.fn("circleChat.clearAgreedDismissals.client")(function* (
  postId: string,
) {
  const tx = yield* TransactionService;

  const dismissals = yield* tx.run(
    builder.memberConversationNudgeDismissal
      .where("postId", "=", postId)
      .where("nudge", "=", "agreed"),
  );

  yield* tx.mutate.memberConversationNudgeDismissal
    .deleteMany(Array.map(dismissals, ({ id }) => ({ id })))
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(dismissals)));
});

interface KeepsAgreementOptions {
  readonly postId: string;
  readonly agreedAt: number;
  readonly phaseChangedAt: number;
  readonly backingMessageIds: ReadonlyArray<string>;
}

const keepsAgreement = Effect.fn("circleChat.keepsAgreement.client")(function* ({
  postId,
  agreedAt,
  phaseChangedAt,
  backingMessageIds,
}: KeepsAgreementOptions) {
  const tx = yield* TransactionService;

  const reopened = yield* tx.run(
    builder.conversationStatusChange
      .where("postId", "=", postId)
      .where("toPhase", "NOT IN", ["agreed", "waiting"])
      .where("createdAt", ">=", agreedAt)
      .one(),
  );
  const backing = yield* tx.run(
    builder.teamMessageBoardPostComment.where("id", "IN", Array.dedupe(backingMessageIds)),
  );
  const latest = yield* tx.run(
    builder.conversationStatusChange
      .where("postId", "=", postId)
      .where("createdAt", "=", phaseChangedAt)
      .one(),
  );
  const seen =
    tx.location === "server" ||
    (latest !== undefined && backing.length === Array.dedupe(backingMessageIds).length);

  return (
    seen && reopened === undefined && !Array.some(backing, ({ createdAt }) => createdAt > agreedAt)
  );
});

export interface PhaseChangeProvenance {
  readonly cardTaskRequestKey: string | null;
  readonly cardTask: StatusCardTask | null;
  readonly confidence: number | null;
  readonly promptVersion: string | null;
  readonly rulesVersion: string | null;
}

export interface RecordPhaseChangeOptions {
  readonly postId: string;
  readonly toPhase: ConversationPhase;
  readonly circleStatusId?: string | null;
  readonly source: ConversationChangeSource;
  readonly cause: ConversationStatusCause;
  readonly actorMemberId: string | null;
  readonly changeId: string;
  readonly evidenceAt: number;
  readonly why?: string | null;
  readonly whyMessageId?: string | null;
  readonly evidenceMessageIds?: ReadonlyArray<string>;
  readonly waitingOnMemberIds?: ReadonlyArray<string>;
  readonly waitingOnRoom?: boolean;
  readonly provenance?: PhaseChangeProvenance;
  readonly agreesAnew?: boolean;
}

const NO_PROVENANCE: PhaseChangeProvenance = {
  cardTaskRequestKey: null,
  cardTask: null,
  confidence: null,
  promptVersion: null,
  rulesVersion: null,
};

interface PhaseGateOptions {
  readonly card: {
    readonly phaseSource: ConversationChangeSource;
    readonly phaseChangedAt: number;
    readonly post?: { readonly currentDecisionId: string | null } | undefined;
  };
  readonly toPhase: ConversationPhase;
  readonly source: ConversationChangeSource;
  readonly evidenceAt: number;
}

const phaseGate = ({ card, toPhase, source, evidenceAt }: PhaseGateOptions) => {
  const decisionId = card.post?.currentDecisionId ?? null;

  if (toPhase === "decided" && decisionId === null) {
    return source === "person" ? "rejected" : "skipped";
  }
  if (source === "machine" && card.phaseSource === "person" && evidenceAt <= card.phaseChangedAt) {
    return "skipped";
  }

  return "open";
};

interface ApplyPhaseChangeOptions extends RecordPhaseChangeOptions {
  readonly teamId: string;
  readonly fromPhase: ConversationPhase;
  readonly fromStatusId: string | null;
  readonly toStatusId: string | null;
  readonly agreedAt: number | null;
  readonly agreesAnew: boolean;
  readonly waitingOn: ReadonlyArray<string>;
  readonly room: boolean;
  readonly now: number;
}

const applyPhaseChange = Effect.fn("circleChat.applyPhaseChange.client")(function* ({
  postId,
  teamId,
  fromPhase,
  toPhase,
  fromStatusId,
  toStatusId,
  source,
  cause,
  actorMemberId,
  changeId,
  evidenceAt,
  why = null,
  whyMessageId = null,
  evidenceMessageIds = [],
  provenance = NO_PROVENANCE,
  agreedAt,
  agreesAnew,
  waitingOn,
  room,
  now,
}: ApplyPhaseChangeOptions) {
  const tx = yield* TransactionService;

  const engages = source === "person" || Array.contains(ENGAGED_PHASES, toPhase);

  yield* tx.mutate.conversationCard.update({
    id: postId,
    phase: toPhase,
    circleStatusId: toStatusId,
    phaseSource: source,
    phaseChangedAt: now,
    waitingWhy: toPhase === "waiting" ? why : null,
    waitingOnRoom: room,
    agreedAt: agreesAnew ? now : agreedAt,
    ...(engages ? { engaged: true } : {}),
    ...(toPhase === "agreed" || toPhase === "waiting"
      ? {}
      : {
          agreedStatement: null,
          agreedMessageId: null,
          agreedEvidenceMessageIds: [],
          agreedProposalScore: null,
        }),
    updatedAt: now,
  });
  yield* clearAgreedDismissals(postId).pipe(Effect.when(() => agreesAnew));
  yield* tx.mutate.conversationStatusChange.insert({
    id: changeId,
    teamId,
    postId,
    conversationId: postId,
    fromPhase,
    toPhase,
    fromStatusId,
    toStatusId,
    source,
    actorMemberId,
    why,
    whyMessageId,
    evidenceMessageIds: Array.fromIterable(evidenceMessageIds),
    waitingOnMemberIds: Array.fromIterable(waitingOn),
    waitingOnRoom: room,
    cause,
    ...provenance,
    evidenceAt,
    createdAt: now,
  });
});

export const recordPhaseChange = Effect.fn("circleChat.recordPhaseChange.client")(function* (
  options: RecordPhaseChangeOptions,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const { postId, toPhase, source, evidenceAt, waitingOnMemberIds = [] } = options;
  const card = yield* tx
    .run(builder.conversationCard.where("id", "=", postId).related("post").one())
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(card)) {
    return {
      applied: false,
      gated: false,
      fromPhase: null,
      toPhase,
      fromStatusId: null,
      toStatusId: null,
    };
  }

  const current = card.value;
  const fromStatusId = current.circleStatusId ?? null;
  const unchanged = {
    applied: false,
    gated: false,
    fromPhase: current.phase,
    toPhase,
    fromStatusId,
    toStatusId: fromStatusId,
  };
  const gate = phaseGate({ card: current, toPhase, source, evidenceAt });

  if (gate === "rejected") {
    return yield* new InvalidArgumentException({
      message: "A conversation is Decided only once it has a decision",
      argumentName: "phase",
    });
  }
  if (gate === "skipped") return { ...unchanged, gated: true };

  const toStatusId = yield* resolveCircleStatusId({
    teamId: current.teamId,
    phase: toPhase,
    requested: options.circleStatusId,
    current: fromStatusId,
  });
  const waitingOn = toPhase === "waiting" ? Array.dedupe(waitingOnMemberIds) : [];
  const room = toPhase === "waiting" && waitingOn.length === 0 && options.waitingOnRoom === true;
  const waitingChanged = yield* syncWaitingOn({
    postId,
    teamId: current.teamId,
    memberIds: waitingOn,
    since: evidenceAt,
    now,
  });
  const repeated =
    source === "machine" &&
    current.phaseSource === "machine" &&
    current.phase === toPhase &&
    fromStatusId === toStatusId &&
    current.waitingOnRoom === room;

  const renewsAgreement = toPhase === "agreed" && options.agreesAnew === true;

  if (repeated && !waitingChanged && !renewsAgreement) return unchanged;

  const returnsToAgreement = yield* Option.match(
    Option.filter(
      Option.fromNullable(current.agreedAt),
      () => current.phase === "waiting" && toPhase === "agreed",
    ),
    {
      onNone: () => Effect.succeed(false),
      onSome: (agreedAt) =>
        keepsAgreement({
          postId,
          agreedAt,
          phaseChangedAt: current.phaseChangedAt,
          backingMessageIds: [
            ...Option.toArray(Option.fromNullable(current.agreedMessageId)),
            ...current.agreedEvidenceMessageIds,
          ],
        }),
    },
  );

  yield* applyPhaseChange({
    ...options,
    teamId: current.teamId,
    fromPhase: current.phase,
    fromStatusId,
    toStatusId,
    agreedAt: current.agreedAt ?? null,
    agreesAnew:
      renewsAgreement ||
      (toPhase === "agreed" && current.phase !== "agreed" && !returnsToAgreement),
    waitingOn,
    room,
    now,
  });

  return {
    applied: true,
    gated: false,
    fromPhase: current.phase,
    toPhase,
    fromStatusId,
    toStatusId,
  };
});
