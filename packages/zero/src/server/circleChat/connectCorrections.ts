import type { ConversationPhase } from "@reintersect/effect/schema";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockCirclePost, lockCirclePosts, lockSystemCircle } from "#mutations/circleChat/access";
import { circleMessages } from "#mutations/circleChat/groups";
import { restoreMergedConversation, retireMergedConversation } from "#mutations/circleChat/merges";
import { recordPhaseChange } from "#mutations/circleChat/phase";
import { placeMessages } from "#mutations/circleChat/placement";
import { personPlacement, recordCorrection } from "#mutations/circleChat/serverHooks";
import { conversationTitleDocument } from "#mutations/circleChat/surface";
import { enqueueStructure, markMirrorApply } from "#server/circleChat/connectApply";
import {
  ApplyCardCorrectionArgsSchema,
  ApplyFilingCorrectionArgsSchema,
} from "#server/circleChat/connectSchemas";

interface CardCorrectionOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly actorId: string;
}

interface RenameOptions extends CardCorrectionOptions {
  readonly titleText: string;
  readonly correctionId: string;
}

const renameFromPeer = Effect.fn("circleChat.connect.renameFromPeer")(function* ({
  teamId,
  postId,
  actorId,
  titleText,
  correctionId,
}: RenameOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx
    .run(builder.conversationCard.where("id", "=", postId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (card.titleSource === "person" && card.titleText === titleText) return;

  yield* tx.mutate.teamMessageBoardPost.update({
    id: postId,
    title: conversationTitleDocument(titleText),
    updatedAt: now,
  });
  yield* tx.mutate.conversationCard.update({
    id: postId,
    titleText,
    titleSource: "person",
    updatedAt: now,
  });
  yield* recordCorrection({
    id: correctionId,
    teamId,
    kind: "rename",
    actorId,
    fromPostId: postId,
    toPostId: postId,
    fromTitle: card.titleText,
    toTitle: titleText,
    cardRevision: card.revision,
  });
});

interface StatusOptions extends CardCorrectionOptions {
  readonly phase: ConversationPhase;
  readonly circleStatusId: string | null;
  readonly changeId: string;
  readonly correctionId: string;
}

const statusFromPeer = Effect.fn("circleChat.connect.statusFromPeer")(function* ({
  teamId,
  postId,
  actorId,
  phase,
  circleStatusId,
  changeId,
  correctionId,
}: StatusOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx
    .run(builder.conversationCard.where("id", "=", postId).one())
    .pipe(Effect.andThen(Option.fromNullable));

  if (card.phase === phase && (card.circleStatusId ?? null) === circleStatusId) return;

  const change = yield* recordPhaseChange({
    postId,
    toPhase: phase,
    circleStatusId,
    source: "person",
    cause: "person",
    actorMemberId: null,
    changeId,
    evidenceAt: now,
  });

  yield* recordCorrection({
    id: correctionId,
    teamId,
    kind: "status_override",
    actorId,
    fromPostId: postId,
    toPostId: postId,
    fromPhase: change.fromPhase,
    toPhase: change.toPhase,
    fromStatusId: change.fromStatusId,
    toStatusId: change.toStatusId,
    cardRevision: card.revision,
  });
});

interface MergeOptions extends CardCorrectionOptions {
  readonly mergedIntoPostId: string | null;
  readonly correctionId: string;
}

const mergeFromPeer = Effect.fn("circleChat.connect.mergeFromPeer")(function* ({
  teamId,
  postId,
  actorId,
  mergedIntoPostId,
  correctionId,
}: MergeOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const post = yield* lockCirclePost(teamId, postId);
  const current = post.mergedIntoPostId ?? null;

  if (current === mergedIntoPostId) return;

  const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

  yield* Option.match(Option.fromNullable(mergedIntoPostId), {
    onSome: (targetPostId) => retireMergedConversation({ post, targetPostId, now }),
    onNone: () => restoreMergedConversation({ post, now }),
  });
  yield* recordCorrection({
    id: correctionId,
    teamId,
    kind: mergedIntoPostId === null ? "unmerge" : "merge",
    actorId,
    fromPostId: mergedIntoPostId === null ? current : postId,
    toPostId: mergedIntoPostId ?? postId,
    cardRevision: card?.revision ?? null,
  });
});

export const circleChatConnectCorrectionMutators = {
  applyFilingCorrection: defineEffectMutator(
    ApplyFilingCorrectionArgsSchema,
    Effect.fn("circleChat.connect.applyFilingCorrection")(function* ({
      args: { teamId, messageId, toPostId, correctionId, actorId },
    }) {
      const tx = yield* TransactionService;

      yield* markMirrorApply;
      yield* lockSystemCircle(teamId);

      const message = yield* tx
        .run(circleMessages(teamId).where("id", "=", messageId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const fromPostId = message.postId ?? null;

      if (fromPostId === toPostId && message.filing === "corrected") return;

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: toPostId === null ? "unfile" : "move",
        actorId,
        messageIds: [messageId],
        fromPostId,
        toPostId,
      });

      const placed = yield* placeMessages({
        teamId,
        messageIds: [messageId],
        toPostId,
        filing: "corrected",
        log: personPlacement(correctionId, actorId),
      });

      yield* enqueueStructure({ teamId, kind: "filing", rowIds: placed.movedIds });
    }),
  ),
  applyCardCorrection: defineEffectMutator(
    ApplyCardCorrectionArgsSchema,
    Effect.fn("circleChat.connect.applyCardCorrection")(function* ({ args }) {
      const { teamId, postId, actorId, rename, status, merge } = args;

      yield* markMirrorApply;
      yield* lockSystemCircle(teamId);
      yield* lockCirclePosts(teamId, [
        postId,
        ...Option.toArray(
          Option.flatMapNullable(
            Option.fromNullable(merge),
            (correction) => correction.mergedIntoPostId,
          ),
        ),
      ]);

      yield* Effect.transposeMapOption(Option.fromNullable(rename), (correction) =>
        renameFromPeer({ teamId, postId, actorId, ...correction }),
      );
      yield* Effect.transposeMapOption(Option.fromNullable(status), (correction) =>
        statusFromPeer({ teamId, postId, actorId, ...correction }),
      );
      yield* Effect.transposeMapOption(Option.fromNullable(merge), (correction) =>
        mergeFromPeer({ teamId, postId, actorId, ...correction }),
      );
      yield* enqueueStructure({ teamId, kind: "card", rowIds: [postId] });
    }),
  ),
};
