import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { type PublicLinkKind, PublicLinkKindSchema } from "@reintersect/effect/types";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  inAccessibleTeamBySession,
  isAdminOrOwner,
  ownedAgentConversation,
  ownedAgentConversationById,
  type SessionCtx,
} from "#helpers/index";
import { chatConversationTitle } from "#mutations/ai/executeTitle";

export const CreatePublicLinkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  kind: PublicLinkKindSchema,
  sourceId: Schema.String,
  includeReplies: Schema.Boolean,
  token: Cuid2Schema,
});

export const RotatePublicLinkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  includeReplies: Schema.Boolean,
  token: Cuid2Schema,
});

export const StopPublicLinkArgsSchema = Schema.Struct({ id: Cuid2Schema });

interface ShareableSourceOptions {
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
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
    title: conversation.title ?? "",
    sourceCountAtSnapshot: conversation.eventCount,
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
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const team = yield* Option.fromNullable(post.team);
  const authorKind = post.author?.kind;

  if (team.external || team.connectPeer != null)
    return yield* new PublicLinkNotShareableError({ reason: "external_circle" });

  if (post.appStreamId !== null || authorKind === "app" || authorKind === "agent")
    return yield* new PublicLinkNotShareableError({ reason: "unsupported_post" });

  if (kind === "post")
    return {
      teamId: team.id,
      postId: post.id,
      decisionId: null,
      agentConversationId: null,
      title: chatConversationTitle(post.title as JSONContent),
      sourceCountAtSnapshot: post.commentCount,
    };

  if (post.currentDecision == null)
    return yield* new PublicLinkNotShareableError({ reason: "no_decision" });

  return {
    teamId: team.id,
    postId: post.id,
    decisionId: post.currentDecision.id,
    agentConversationId: null,
    title: post.currentDecision.titleText,
    sourceCountAtSnapshot: 0,
  };
});

const shareableSource = Effect.fn("publicLinks.shareableSource.client")(function* (
  options: ShareableSourceOptions,
) {
  if (options.kind === "agentChat") return yield* chatSource(options);

  return yield* postSource(options);
});

export const publicLinkClientMutators = {
  create: defineEffectMutator(
    CreatePublicLinkArgsSchema,
    Effect.fn("publicLinks.create.client")(function* ({
      args: { id, kind, sourceId, includeReplies, token },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const source = yield* shareableSource({ kind, sourceId, ctx });
      const existing = yield* tx.run(
        (kind === "agentChat"
          ? builder.publicLink.where("agentConversationId", "=", sourceId)
          : builder.publicLink.where("postId", "=", sourceId).where("kind", "=", kind)
        ).one(),
      );

      if (existing !== undefined) return;

      yield* tx.mutate.publicLink.insert({
        id,
        organizationId: ctx.orgId,
        kind,
        token,
        ...source,
        includeReplies: kind === "post" && includeReplies,
        createdById: ctx.memberId,
        snapshotAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  rotate: defineEffectMutator(
    RotatePublicLinkArgsSchema,
    Effect.fn("publicLinks.rotate.client")(function* ({
      args: { id, includeReplies, token },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const link = yield* tx
        .run(builder.publicLink.where("id", "=", id).where("organizationId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const sourceId = yield* Option.fromNullable(link.agentConversationId ?? link.postId);
      const source = yield* shareableSource({ kind: link.kind, sourceId, ctx });

      yield* tx.mutate.publicLink.update({
        id,
        token,
        ...source,
        includeReplies: link.kind === "post" && includeReplies,
        createdById: ctx.memberId,
        snapshotAt: now,
        updatedAt: now,
      });
    }),
  ),
  stop: defineEffectMutator(
    StopPublicLinkArgsSchema,
    Effect.fn("publicLinks.stop.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.publicLink
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .where(({ exists, or }) =>
              or(
                exists("post", inAccessibleTeamBySession(ctx)),
                exists("agentConversation", ownedAgentConversation(ctx)),
                exists("organization", (organization) =>
                  organization.whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
                ),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.publicLink.delete({ id });
    }),
  ),
};
