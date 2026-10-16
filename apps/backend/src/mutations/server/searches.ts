import type { SessionCtx } from "@reintersect/zero/helpers";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  accessibleAgentConversation,
  hasActiveTeamMemberBySession,
  SearchResultTypeSchema,
  SearchSurfaceSchema,
} from "@reintersect/zero/helpers";
import { searchesClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, identity, Match, Option, Schema } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { defineServerEffectMutator } from "#zero/effect/server";

const CreateSearchArgs = Schema.Struct({
  query: Schema.String,
  id: Cuid2Schema,
  type: SearchResultTypeSchema,
  surface: SearchSurfaceSchema,
  postId: Schema.optional(Schema.String),
  circleId: Schema.optional(Schema.String),
  memberId: Schema.optional(Schema.String),
  decisionId: Schema.optional(Schema.String),
  fileUploadId: Schema.optional(Schema.String),
  agentConversationId: Schema.optional(Schema.String),
  actionId: Schema.optional(Schema.String),
  appId: Schema.optional(Schema.String),
  createdAt: Schema.Int,
});

const found = <Row, E, R>(query: Effect.Effect<Row | undefined, E, R>) =>
  Effect.map(query, (row) => row !== undefined);

const fileLocationReadable = Effect.fn("searches.fileLocationReadable")(function* (
  session: SessionCtx,
  fileUploadId: string,
) {
  const tx = yield* TransactionService;

  const file = yield* tx.run(
    builder.fileUpload
      .where("id", "=", fileUploadId)
      .where("status", "=", "Uploaded")
      .whereExists("member", (member) => member.where("organizationId", "=", session.orgId))
      .one(),
  );

  if (file === undefined) return false;

  const ownUnattached =
    file.memberId === session.memberId &&
    file.uploadLocation === null &&
    file.agentConversationId === null;

  if (ownUnattached) return true;

  const teamAccess = hasActiveTeamMemberBySession(session);
  const conversationAccess = accessibleAgentConversation(session);

  return yield* Match.value(file).pipe(
    Match.when({ uploadLocation: "Post", locationId: Match.string }, ({ locationId }) =>
      found(
        tx.run(
          builder.teamMessageBoardPost
            .where("id", "=", locationId)
            .whereExists("team", teamAccess)
            .one(),
        ),
      ),
    ),
    Match.when({ uploadLocation: "Comment", locationId: Match.string }, ({ locationId }) =>
      found(
        tx.run(
          builder.teamMessageBoardPostComment
            .where("id", "=", locationId)
            .whereExists("post", (post) => post.whereExists("team", teamAccess))
            .one(),
        ),
      ),
    ),
    Match.when({ uploadLocation: Match.null }, () =>
      found(
        tx.run(
          builder.fileUpload
            .where("id", "=", fileUploadId)
            .where(({ exists, or }) =>
              or(
                exists("agentConversation", conversationAccess),
                exists("agentConversationAttachment", (attachment) =>
                  attachment.where(({ exists: attached, or: either }) =>
                    either(
                      attached("userMessage", (message) =>
                        message.whereExists("conversation", conversationAccess),
                      ),
                      attached("assistantMessage", (message) =>
                        message.whereExists("conversation", conversationAccess),
                      ),
                    ),
                  ),
                ),
              ),
            )
            .one(),
        ),
      ),
    ),
    Match.orElse(() => Effect.succeed(false)),
  );
});

const targetsReadable = Effect.fn("searches.targetsReadable")(function* (
  {
    agentConversationId,
    appId,
    circleId,
    decisionId,
    fileUploadId,
    memberId,
    postId,
  }: Pick<
    typeof CreateSearchArgs.Type,
    | "agentConversationId"
    | "appId"
    | "circleId"
    | "decisionId"
    | "fileUploadId"
    | "memberId"
    | "postId"
  >,
  session: SessionCtx,
) {
  const tx = yield* TransactionService;
  const teamAccess = hasActiveTeamMemberBySession(session);

  const checks = Array.getSomes([
    Option.map(Option.fromNullable(postId), (id) =>
      found(
        tx.run(
          builder.teamMessageBoardPost.where("id", "=", id).whereExists("team", teamAccess).one(),
        ),
      ),
    ),
    Option.map(Option.fromNullable(circleId), (id) =>
      found(tx.run(builder.team.where("id", "=", id).where("orgId", "=", session.orgId).one())),
    ),
    Option.map(Option.fromNullable(memberId), (id) =>
      found(
        tx.run(
          builder.member.where("id", "=", id).where("organizationId", "=", session.orgId).one(),
        ),
      ),
    ),
    Option.map(Option.fromNullable(decisionId), (id) =>
      found(
        tx.run(
          builder.teamMessageBoardPostDecision
            .where("id", "=", id)
            .whereExists("post", (post) => post.whereExists("team", teamAccess))
            .one(),
        ),
      ),
    ),
    Option.map(Option.fromNullable(fileUploadId), (id) => fileLocationReadable(session, id)),
    Option.map(Option.fromNullable(agentConversationId), (id) =>
      found(
        tx.run(
          accessibleAgentConversation(session)(
            builder.memberAgentConversation
              .where("id", "=", id)
              .where("organizationId", "=", session.orgId),
          ).one(),
        ),
      ),
    ),
    Option.map(Option.fromNullable(appId), (id) =>
      found(
        tx.run(
          builder.appInstall
            .where("appId", "=", id)
            .where("organizationId", "=", session.orgId)
            .where("status", "IN", [...LIVE_APP_INSTALL_STATUSES])
            .where(({ and, cmp, or }) =>
              or(
                cmp("kind", "=", "Workspace"),
                and(cmp("kind", "=", "DevMember"), cmp("memberId", "=", session.memberId)),
              ),
            )
            .whereExists("app", (app) => app.where("archivedAt", "IS", null))
            .one(),
        ),
      ),
    ),
  ]);

  return yield* Effect.every(checks, identity);
});

export const searchesServerMutators = {
  create: defineServerEffectMutator(
    CreateSearchArgs,
    Effect.fn("searches.create.server")(function* ({
      args: { id, createdAt: rawCreatedAt, ...restSearchArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      const readable = yield* targetsReadable(restSearchArgs, ctx);

      if (!readable) return;

      yield* searchesClientMutators.create.effect({
        args: { id, createdAt, ...restSearchArgs },
        ctx,
      });

      const {
        actionId,
        agentConversationId,
        appId,
        circleId,
        decisionId,
        fileUploadId,
        memberId,
        postId,
        query,
        surface,
        type,
      } = restSearchArgs;

      const selectedTarget = Match.value(type).pipe(
        Match.when("post", () => ({ target_post_id: postId })),
        Match.when("circle", () => ({ target_circle_id: circleId })),
        Match.when("member", () => ({ target_member_id: memberId })),
        Match.when("decision", () => ({ target_decision_id: decisionId, target_post_id: postId })),
        Match.when("file", () => ({ target_file_upload_id: fileUploadId })),
        Match.when("agent_conversation", () => ({
          target_agent_conversation_id: agentConversationId,
        })),
        Match.when("link", () => ({})),
        Match.when("app_object", () => ({ target_app_id: appId })),
        Match.when("action", () => ({ target_action_id: actionId })),
        Match.exhaustive,
      );

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("search_result_opened", {
          query_length: query.length,
          result_type: type,
          search_surface: surface,
          ...selectedTarget,
        }),
      );
    }),
  ),
};
