import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import {
  type PublicLinkKind,
  PublicLinkKindSchema,
  type PublicLinkShape,
  PublicLinkShapeSchema,
} from "@reintersect/effect/types";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import {
  hasActiveTeamMemberBySession,
  inAccessibleTeamBySession,
  isAdminOrOwner,
  ownedAgentConversation,
  readableNarrowedStory,
  type SessionCtx,
} from "#helpers/index";
import { requireWholeConversationRight } from "#mutations/publicLinkChatSources";
import { shareableSource } from "#mutations/publicLinkSources";

export const CreatePublicLinkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  kind: PublicLinkKindSchema,
  sourceId: Schema.String,
  includeReplies: Schema.Boolean,
  includePeople: Schema.optional(Schema.Boolean),
  shape: Schema.optional(PublicLinkShapeSchema),
  token: Cuid2Schema,
});

export const RotatePublicLinkArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  includeReplies: Schema.Boolean,
  includePeople: Schema.optional(Schema.Boolean),
  shape: Schema.optional(PublicLinkShapeSchema),
  token: Cuid2Schema,
});

export const StopPublicLinkArgsSchema = Schema.Struct({ id: Cuid2Schema });

interface ExistingLinkOptions {
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
  readonly ctx: SessionCtx;
}

const existingLink = ({ kind, sourceId, ctx }: ExistingLinkOptions) =>
  Match.value(kind).pipe(
    Match.when("agentChat", () => builder.publicLink.where("agentConversationId", "=", sourceId)),
    Match.when("passport", () => builder.publicLink.where("passportMemberId", "=", ctx.memberId)),
    Match.whenOr("post", "decision", "chatConversation", (postKind) =>
      builder.publicLink.where("postId", "=", sourceId).where("kind", "=", postKind),
    ),
    Match.when("chatMessage", () => builder.publicLink.where("messageId", "=", sourceId)),
    Match.when("story", () => builder.publicLink.where("storyId", "=", sourceId)),
    Match.exhaustive,
  );

interface ChosenShapeOptions {
  readonly kind: PublicLinkKind;
  readonly shape: PublicLinkShape | undefined;
  readonly fallback: PublicLinkShape;
}

const chosenShape = ({ kind, shape, fallback }: ChosenShapeOptions) =>
  kind === "chatConversation" ? (shape ?? fallback) : "whole";

export const publicLinkClientMutators = {
  create: defineEffectMutator(
    CreatePublicLinkArgsSchema,
    Effect.fn("publicLinks.create.client")(function* ({
      args: { id, kind, sourceId, includeReplies, includePeople = false, shape, token },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const linkShape = chosenShape({ kind, shape, fallback: "outcome" });
      const source = yield* shareableSource({ kind, sourceId, shape: linkShape, ctx });
      const existing = yield* tx.run(existingLink({ kind, sourceId, ctx }).one());

      if (existing !== undefined) return;

      yield* tx.mutate.publicLink.insert({
        id,
        organizationId: ctx.orgId,
        kind,
        token,
        ...source,
        includeReplies: kind === "post" && includeReplies,
        includePeople: kind === "passport" && includePeople,
        shape: linkShape,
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
      args: { id, includeReplies, includePeople, shape, token },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const link = yield* tx
        .run(builder.publicLink.where("id", "=", id).where("organizationId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const sourceId = yield* Option.fromNullable(
        link.agentConversationId ??
          link.postId ??
          link.passportMemberId ??
          link.messageId ??
          link.storyId,
      );
      const linkShape = chosenShape({ kind: link.kind, shape, fallback: link.shape });

      if (link.kind === "chatConversation" && linkShape === "whole") {
        yield* requireWholeConversationRight({ link, ctx });
      }

      const source = yield* shareableSource({ kind: link.kind, sourceId, shape: linkShape, ctx });

      yield* tx.mutate.publicLink.update({
        id,
        token,
        ...source,
        sourceCountAtSnapshot:
          link.kind === "passport" ? link.sourceCountAtSnapshot : source.sourceCountAtSnapshot,
        includeReplies: link.kind === "post" && includeReplies,
        includePeople: link.kind === "passport" && (includePeople ?? link.includePeople),
        shape: linkShape,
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
            .where(({ cmp, exists, or }) =>
              or(
                exists("post", inAccessibleTeamBySession(ctx)),
                exists("message", (message) =>
                  message.whereExists("team", hasActiveTeamMemberBySession(ctx)),
                ),
                exists("agentConversation", ownedAgentConversation(ctx)),
                cmp("passportMemberId", "=", ctx.memberId),
                exists("story", readableNarrowedStory(ctx)),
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
