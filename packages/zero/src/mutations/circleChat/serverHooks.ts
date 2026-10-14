import type {
  CorrectionLogEntry,
  PlacementLogContext,
  PlacementLogEntry,
  ProactiveFeedbackLogEntry,
  ReactionRemovalLogEntry,
  TombstoneLogEntry,
} from "#mutations/circleChat/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Context, Effect, Option } from "effect";
import { builder } from "#builder";

export class CircleChatServerLog extends Context.Tag("@reintersect/zero/CircleChatServerLog")<
  CircleChatServerLog,
  {
    readonly placements: (entries: ReadonlyArray<PlacementLogEntry>) => Effect.Effect<void>;
    readonly correction: (entry: CorrectionLogEntry) => Effect.Effect<void>;
    readonly tombstones: (entry: TombstoneLogEntry) => Effect.Effect<void>;
    readonly circleTombstones: (teamId: string) => Effect.Effect<void>;
    readonly reactionRemovals: (
      entries: ReadonlyArray<ReactionRemovalLogEntry>,
    ) => Effect.Effect<void>;
    readonly proactiveFeedback: (entry: ProactiveFeedbackLogEntry) => Effect.Effect<void>;
  }
>() {}

export class CircleChatFlag extends Context.Tag("@reintersect/zero/CircleChatFlag")<
  CircleChatFlag,
  { readonly isEnabled: (organizationId: string) => Effect.Effect<boolean> }
>() {}

const MISSING_SERVER_LOG =
  "CircleChatServerLog is missing from a server transaction; provide serverTransactionContext";

const serverLog = Effect.gen(function* () {
  const tx = yield* TransactionService;
  const log = yield* Effect.serviceOption(CircleChatServerLog);

  if (tx.location === "server" && Option.isNone(log)) {
    return yield* Effect.dieMessage(MISSING_SERVER_LOG);
  }

  return Option.filter(log, () => tx.location === "server");
});

export const logPlacements = Effect.fn("circleChat.logPlacements")(function* (
  entries: ReadonlyArray<PlacementLogEntry>,
) {
  const log = yield* serverLog;

  if (!Array.isNonEmptyReadonlyArray(entries)) return;

  yield* Effect.transposeMapOption(log, (writer) => writer.placements(entries));
});

export const logCorrection = Effect.fn("circleChat.logCorrection")(function* (
  entry: CorrectionLogEntry,
) {
  const log = yield* serverLog;

  yield* Effect.transposeMapOption(log, (writer) => writer.correction(entry));
});

export const logTombstones = Effect.fn("circleChat.logTombstones")(function* (
  entry: TombstoneLogEntry,
) {
  const log = yield* serverLog;

  if (!Array.isNonEmptyReadonlyArray(entry.entityIds)) return;

  yield* Effect.transposeMapOption(log, (writer) => writer.tombstones(entry));
});

export const logCircleTombstones = Effect.fn("circleChat.logCircleTombstones")(function* (
  teamId: string,
) {
  const log = yield* serverLog;

  yield* Effect.transposeMapOption(log, (writer) => writer.circleTombstones(teamId));
});

export const logReactionRemovals = Effect.fn("circleChat.logReactionRemovals")(function* (
  entries: ReadonlyArray<ReactionRemovalLogEntry>,
) {
  const log = yield* serverLog;

  if (!Array.isNonEmptyReadonlyArray(entries)) return;

  yield* Effect.transposeMapOption(log, (writer) => writer.reactionRemovals(entries));
});

export const logProactiveFeedback = Effect.fn("circleChat.logProactiveFeedback")(function* (
  entry: ProactiveFeedbackLogEntry,
) {
  const log = yield* serverLog;

  yield* Effect.transposeMapOption(log, (writer) => writer.proactiveFeedback(entry));
});

export const isChatFlagEnabled = Effect.fn("circleChat.isChatFlagEnabled")(function* (
  teamId: string,
) {
  const tx = yield* TransactionService;
  const flag = yield* Effect.serviceOption(CircleChatFlag);

  if (tx.location !== "server" || Option.isNone(flag)) return false;

  const team = yield* tx.run(builder.team.where("id", "=", teamId).one());

  if (team === undefined) return false;

  return yield* flag.value.isEnabled(team.orgId);
});

export const personPlacement = (correctionId: string, memberId: string): PlacementLogContext => ({
  source: "person",
  requestKey: correctionId,
  actorId: memberId,
  correctionId,
});

type CorrectionFields = Pick<CorrectionLogEntry, "id" | "teamId" | "kind" | "actorId"> &
  Partial<Omit<CorrectionLogEntry, "id" | "teamId" | "kind" | "actorId">>;

export const recordCorrection = (fields: CorrectionFields) =>
  logCorrection({
    messageIds: [],
    fromPostId: null,
    toPostId: null,
    fromPhase: null,
    toPhase: null,
    fromStatusId: null,
    toStatusId: null,
    fromTitle: null,
    toTitle: null,
    agreedStatement: null,
    fromStatusLabel: null,
    cardRevision: null,
    ...fields,
  });
