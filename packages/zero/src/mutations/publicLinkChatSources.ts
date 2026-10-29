import type { PublicLinkShape } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import {
  hasActiveTeamMemberBySession,
  inAccessibleTeamBySession,
  isTeamAdminOrOwner,
  postCounts,
  type SessionCtx,
} from "#helpers/index";
import { chatConversationTitle } from "#mutations/ai/executeTitle";
import { rejectStagedMessage } from "#mutations/stagedMessages";

export interface ChatSourceOptions {
  readonly sourceId: string;
  readonly shape: PublicLinkShape;
  readonly ctx: SessionCtx;
}

interface ChatCircle {
  readonly kind: string;
  readonly external: boolean;
  readonly connectPeer?: unknown;
}

const requireShareableChatCircle = Effect.fn("publicLinks.requireShareableChatCircle.client")(
  function* (team: ChatCircle) {
    if (team.external || team.connectPeer != null)
      return yield* new PublicLinkNotShareableError({ reason: "external_circle" });

    if (team.kind !== "chat") return yield* new PublicLinkNotShareableError({ reason: "not_chat" });
  },
);

export const chatMessageSource = Effect.fn("publicLinks.chatMessageSource.client")(function* ({
  sourceId,
  ctx,
}: ChatSourceOptions) {
  const tx = yield* TransactionService;

  const message = yield* tx
    .run(
      builder.teamMessageBoardPostComment
        .where("id", "=", sourceId)
        .whereExists("team", hasActiveTeamMemberBySession(ctx))
        .related("team", (circle) => circle.related("connectPeer"))
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const team = yield* Option.fromNullable(message.team);

  yield* rejectStagedMessage(message);
  yield* requireShareableChatCircle(team);

  if (message.internal)
    return yield* new PublicLinkNotShareableError({ reason: "unsupported_message" });

  return {
    teamId: team.id,
    postId: null,
    decisionId: null,
    agentConversationId: null,
    passportMemberId: null,
    messageId: message.id,
    storyId: null,
    title: "",
    sourceCountAtSnapshot: 0,
  };
});

export const chatConversationSource = Effect.fn("publicLinks.chatConversationSource.client")(
  function* ({ sourceId, shape, ctx }: ChatSourceOptions) {
    const tx = yield* TransactionService;

    const post = yield* tx
      .run(
        inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost.where("id", "=", sourceId))
          .related("team", (circle) => circle.related("connectPeer"))
          .related("card")
          .related("counts")
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));
    const team = yield* Option.fromNullable(post.team);

    yield* requireShareableChatCircle(team);

    if (post.appStreamId !== null)
      return yield* new PublicLinkNotShareableError({ reason: "unsupported_post" });

    const card = yield* Option.fromNullable(post.card).pipe(
      Option.filter(() => post.mergedIntoPostId === null),
      Effect.catchTag(
        "NoSuchElementException",
        () => new PublicLinkNotShareableError({ reason: "no_conversation" }),
      ),
    );

    return {
      teamId: team.id,
      postId: post.id,
      decisionId: post.currentDecisionId,
      agentConversationId: null,
      passportMemberId: null,
      messageId: null,
      storyId: null,
      title:
        card.titleText.trim() ||
        chatConversationTitle(post.title as JSONContent, post.aiGeneratedTitle),
      sourceCountAtSnapshot: shape === "whole" ? postCounts(post).commentCount : card.revision,
    };
  },
);

export interface WholeConversationRightOptions {
  readonly link: { readonly teamId: string | null; readonly createdById: string };
  readonly ctx: SessionCtx;
}

export const requireWholeConversationRight = Effect.fn(
  "publicLinks.requireWholeConversationRight.client",
)(function* ({ link, ctx }: WholeConversationRightOptions) {
  const tx = yield* TransactionService;

  if (link.createdById === ctx.memberId) return;

  const teamId = yield* Option.fromNullable(link.teamId).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () => new PublicLinkNotShareableError({ reason: "not_owner" }),
    ),
  );
  const admin = yield* tx.run(
    isTeamAdminOrOwner(ctx)(builder.teamMember.where("teamId", "=", teamId)).one(),
  );

  if (admin === undefined) return yield* new PublicLinkNotShareableError({ reason: "not_owner" });
});
