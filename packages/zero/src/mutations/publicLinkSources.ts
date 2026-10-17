import type { PublicLinkKind, PublicLinkShape } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Effect, Match, Option } from "effect";
import { builder } from "#builder";
import {
  conversationTurnState,
  inAccessibleTeamBySession,
  ownedAgentConversationById,
  postCounts,
  type SessionCtx,
} from "#helpers/index";
import { chatConversationTitle } from "#mutations/ai/executeTitle";
import { chatConversationSource, chatMessageSource } from "#mutations/publicLinkChatSources";

export interface ShareableSourceOptions {
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
  readonly shape: PublicLinkShape;
  readonly ctx: SessionCtx;
}

const chatSource = Effect.fn("publicLinks.chatSource.client")(function* ({
  sourceId,
  ctx,
}: ShareableSourceOptions) {
  const tx = yield* TransactionService;

  const conversation = yield* tx
    .run(
      ownedAgentConversationById(
        ctx,
        sourceId,
      )(builder.memberAgentConversation)
        .where("organizationId", "=", ctx.orgId)
        .related("state")
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new PublicLinkNotShareableError({ reason: "not_owner" }),
      ),
    );

  return {
    teamId: null,
    postId: null,
    decisionId: null,
    agentConversationId: conversation.id,
    passportMemberId: null,
    messageId: null,
    title: conversation.title ?? "",
    sourceCountAtSnapshot: conversationTurnState(conversation).eventCount,
  };
});

const passportSource = Effect.fn("publicLinks.passportSource.client")(function* ({
  sourceId,
  ctx,
}: ShareableSourceOptions) {
  const tx = yield* TransactionService;

  if (sourceId !== ctx.memberId)
    return yield* new PublicLinkNotShareableError({ reason: "not_owner" });

  const member = yield* tx
    .run(
      builder.member
        .where("id", "=", ctx.memberId)
        .where("organizationId", "=", ctx.orgId)
        .where("deactivated", "=", false)
        .related("user")
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new PublicLinkNotShareableError({ reason: "not_owner" }),
      ),
    );

  return {
    teamId: null,
    postId: null,
    decisionId: null,
    agentConversationId: null,
    passportMemberId: member.id,
    messageId: null,
    title: userDisplayName(member.user),
    sourceCountAtSnapshot: 0,
  };
});

const postSource = Effect.fn("publicLinks.postSource.client")(function* ({
  kind,
  sourceId,
  ctx,
}: ShareableSourceOptions) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(
      inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost.where("id", "=", sourceId))
        .related("team", (circle) => circle.related("connectPeer"))
        .related("author")
        .related("currentDecision")
        .related("counts")
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const team = yield* Option.fromNullable(post.team);
  const authorKind = post.author?.kind;
  const derivedDecision = kind === "decision" && post.fromChat && authorKind === "agent";

  if (team.external || team.connectPeer != null)
    return yield* new PublicLinkNotShareableError({ reason: "external_circle" });

  if (
    post.appStreamId !== null ||
    authorKind === "app" ||
    (authorKind === "agent" && !derivedDecision)
  )
    return yield* new PublicLinkNotShareableError({ reason: "unsupported_post" });

  if (post.mergedIntoPostId !== null)
    return yield* new PublicLinkNotShareableError({ reason: "no_conversation" });

  if (kind === "post")
    return {
      teamId: team.id,
      postId: post.id,
      decisionId: null,
      agentConversationId: null,
      passportMemberId: null,
      messageId: null,
      title: chatConversationTitle(post.title as JSONContent, post.aiGeneratedTitle),
      sourceCountAtSnapshot: postCounts(post).commentCount,
    };

  if (post.currentDecision == null)
    return yield* new PublicLinkNotShareableError({ reason: "no_decision" });

  return {
    teamId: team.id,
    postId: post.id,
    decisionId: post.currentDecision.id,
    agentConversationId: null,
    passportMemberId: null,
    messageId: null,
    title: post.currentDecision.titleText,
    sourceCountAtSnapshot: 0,
  };
});

export const shareableSource = Effect.fn("publicLinks.shareableSource.client")(function* (
  options: ShareableSourceOptions,
) {
  return yield* Match.value(options.kind).pipe(
    Match.when("agentChat", () => chatSource(options)),
    Match.when("passport", () => passportSource(options)),
    Match.whenOr("post", "decision", () => postSource(options)),
    Match.when("chatMessage", () => chatMessageSource(options)),
    Match.when("chatConversation", () => chatConversationSource(options)),
    Match.exhaustive,
  );
});
