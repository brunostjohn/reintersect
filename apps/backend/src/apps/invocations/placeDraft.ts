import type { InvocationInstall, PublicDraft } from "./types";
import { announceAttachedIntegrationBlock } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { announceAppReply } from "#public/apps/appReplies";
import { appendAppDmMessage } from "#public/apps/dmMessageWriter";
import { appendAppReply } from "#public/apps/replyWriter";

export const blockPosted = (blockId: Option.Option<string>) =>
  Option.match(blockId, { onNone: () => ({}), onSome: (id) => ({ blockId: id }) });

const announceBlock = (blockId: Option.Option<string>) =>
  Effect.transposeMapOption(blockId, (id) =>
    announceAttachedIntegrationBlock(id).pipe(
      logAndIgnoreFailure({ label: "Announcing an app block failed", context: { blockId: id } }),
    ),
  );

export interface PlacePublicDraftOptions {
  readonly install: InvocationInstall;
  readonly invocationId: string;
  readonly draft: PublicDraft;
}

export const placePublicDraft = Effect.fn("appInvocations.placePublicDraft")(function* ({
  install,
  invocationId,
  draft,
}: PlacePublicDraftOptions) {
  return yield* Match.value(draft).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ target, actorId, content, blockId }) =>
        Effect.map(
          appendAppReply({ target, actorId, content, claimBlockId: blockId }),
          (reply) => ({
            posted: { resultCommentId: reply.commentId, ...blockPosted(blockId) },
            afterCommit: announceAppReply({ reply, target, actorId, content }).pipe(
              Effect.andThen(announceBlock(blockId)),
            ),
          }),
        ),
      dm: ({ target, content, blockId }) =>
        Effect.map(
          appendAppDmMessage({ target, install, invocationId, content, claimBlockId: blockId }),
          ({ messageId }) => ({
            posted: { resultMessageId: messageId, ...blockPosted(blockId) },
            afterCommit: announceBlock(blockId),
          }),
        ),
    }),
  );
});
