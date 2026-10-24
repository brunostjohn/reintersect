import type { MirroredCard, MirroredCircleStatus } from "#server/circleChat/connectSchemas";
import { TransactionService } from "@reintersect/effect/clientServices";
import { SET_CONNECT_APPLY_SQL } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashSet, Option } from "effect";
import { builder } from "#builder";
import { restoreMergedConversation, retireMergedConversation } from "#mutations/circleChat/merges";
import { CircleChatServerLog } from "#mutations/circleChat/serverHooks";
import { conversationTitleDocument } from "#mutations/circleChat/surface";
import { ServerDbTransaction } from "#server/circleChat/dbTransaction";

export type StructureKind = "card" | "filing" | "circleStatus";

const ENQUEUE_STRUCTURE_SQL = `SELECT connect_enqueue_structure($1, $2::"ConnectObjectKind", $3, false)`;

export const markMirrorApply = Effect.gen(function* () {
  const db = yield* ServerDbTransaction;

  yield* db.query(SET_CONNECT_APPLY_SQL, []);
});

export const SILENT_SERVER_LOG = CircleChatServerLog.of({
  placements: () => Effect.void,
  correction: () => Effect.void,
  tombstones: () => Effect.void,
  circleTombstones: () => Effect.void,
  reactionRemovals: () => Effect.void,
  proactiveFeedback: () => Effect.void,
});

export interface EnqueueStructureOptions {
  readonly teamId: string;
  readonly kind: StructureKind;
  readonly rowIds: ReadonlyArray<string>;
}

export const enqueueStructure = Effect.fn("circleChat.connect.enqueueStructure")(function* ({
  teamId,
  kind,
  rowIds,
}: EnqueueStructureOptions) {
  const db = yield* ServerDbTransaction;

  yield* Effect.forEach(
    Array.dedupe(rowIds),
    (rowId) => db.query(ENQUEUE_STRUCTURE_SQL, [teamId, kind, rowId]),
    { discard: true },
  );
});

interface ApplyMirroredCardOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly card: MirroredCard;
}

const insertMissingChanges = Effect.fn("circleChat.connect.insertMissingChanges")(function* ({
  teamId,
  postId,
  card,
}: ApplyMirroredCardOptions) {
  const tx = yield* TransactionService;

  const ids = Array.map(card.statusChanges, ({ id }) => id);
  const known = yield* Effect.if(Array.isNonEmptyReadonlyArray(ids), {
    onTrue: () => tx.run(builder.conversationStatusChange.where("id", "IN", ids)),
    onFalse: () => Effect.succeed([]),
  });
  const knownIds = HashSet.fromIterable(Array.map(known, ({ id }) => id));

  const missing = Array.filter(card.statusChanges, ({ id }) => !HashSet.has(knownIds, id));

  yield* Effect.forEach(
    missing,
    (change) =>
      tx.mutate.conversationStatusChange.insert({
        ...change,
        teamId,
        postId,
        conversationId: postId,
        actorMemberId: null,
        evidenceMessageIds: [...change.evidenceMessageIds],
        waitingOnMemberIds: [],
      }),
    { discard: true },
  );

  return Array.map(missing, ({ id }) => id);
});

export const applyMirroredCard = Effect.fn("circleChat.connect.applyMirroredCard")(function* (
  options: ApplyMirroredCardOptions,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const { teamId, postId, card } = options;
  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).where("teamId", "=", teamId).one())
    .pipe(Effect.map(Option.fromNullable));
  const existing = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

  if (Option.isNone(post) || existing === undefined) return Option.none<ReadonlyArray<string>>();

  const { mergedIntoPostId, statusChanges, ...fields } = card;

  yield* tx.mutate.conversationCard.update({
    ...fields,
    id: postId,
    engaged: fields.engaged || existing.engaged,
    agreedEvidenceMessageIds: [...fields.agreedEvidenceMessageIds],
    openQuestions: Array.map(fields.openQuestions, (question) => ({
      ...question,
      addressedTo: [...question.addressedTo],
    })),
    updatedAt: now,
  });
  yield* tx.mutate.teamMessageBoardPost
    .update({
      id: postId,
      title: conversationTitleDocument(card.titleSource === "person" ? card.titleText : ""),
      aiGeneratedTitle:
        card.titleSource === "machine" && card.titleText !== "" ? card.titleText : null,
    })
    .pipe(Effect.when(() => post.value.fromChat));
  yield* Effect.when(
    Option.match(Option.fromNullable(mergedIntoPostId), {
      onNone: () => restoreMergedConversation({ post: post.value, now }),
      onSome: (targetPostId) => retireMergedConversation({ post: post.value, targetPostId, now }),
    }),
    () => (post.value.mergedIntoPostId ?? null) !== mergedIntoPostId,
  );
  return Option.some(yield* insertMissingChanges(options));
});

export const writeCircleStatus = Effect.fn("circleChat.connect.writeCircleStatus")(function* (
  teamId: string,
  status: MirroredCircleStatus,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const existing = yield* tx.run(builder.circleStatus.where("id", "=", status.id).one());
  const fields = {
    phase: status.phase,
    label: status.label,
    icon: status.icon,
    state: status.state,
    examplePostIds: [...status.examplePostIds],
    position: status.position,
    reviewedAt: status.reviewedAt,
    updatedAt: now,
  };

  yield* Effect.if(existing === undefined, {
    onTrue: () =>
      tx.mutate.circleStatus.insert({
        ...fields,
        id: status.id,
        teamId,
        reviewedByMemberId: null,
        createdAt: status.createdAt,
      }),
    onFalse: () => tx.mutate.circleStatus.update({ ...fields, id: status.id }),
  });
});
