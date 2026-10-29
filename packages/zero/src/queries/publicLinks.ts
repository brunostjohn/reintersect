import type { SessionCtx } from "#helpers/index";
import { Match, Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleAgentConversationById,
  hasAccess,
  hasAccessToTeam,
  isAdminOrOwner,
  isTeamMember,
  PaginationDir,
  paginate,
  readableNarrowedStory,
} from "#helpers/index";

const PUBLIC_LINK_TOKEN_LENGTH = 43;

const SETTLED_TOKEN_PATTERN = "_".repeat(PUBLIC_LINK_TOKEN_LENGTH);

const CIRCLE_MARKER_KINDS = ["post", "chatMessage", "chatConversation"] as const;

const LinkPageArgs = Schema.Struct({
  limit: Schema.Number,
  dir: PaginationDir,
  start: Schema.NullOr(Schema.Struct({ id: Schema.String, snapshotAt: Schema.Number })),
});

const RecapPageArgs = Schema.Struct({
  limit: Schema.Number,
  dir: PaginationDir,
  start: Schema.NullOr(Schema.Struct({ id: Schema.String, recapSharedAt: Schema.Number })),
});

const RowIdArgs = Schema.Struct({ id: Schema.String });

const settledLinks = (ctx: SessionCtx) =>
  builder.publicLink
    .where("organizationId", "=", ctx.orgId)
    .where("token", "LIKE", SETTLED_TOKEN_PATTERN)
    .related("createdBy", (member) => member.related("user"))
    .related("team", (team) => team.whereExists("teamMembers", isTeamMember(ctx)));

const myLinks = (ctx: SessionCtx) =>
  settledLinks(ctx)
    .where("createdById", "=", ctx.memberId)
    .where(({ cmp, exists, or }) =>
      or(
        cmp("kind", "=", "agentChat"),
        cmp("kind", "=", "passport"),
        exists("team", hasAccess(ctx)),
        exists("story", readableNarrowedStory(ctx)),
      ),
    );

const workspaceLinks = (ctx: SessionCtx) =>
  settledLinks(ctx).whereExists(
    "organization",
    (organization) =>
      organization
        .where("id", "=", ctx.orgId)
        .whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
    { scalar: true },
  );

const myRecaps = (ctx: SessionCtx) =>
  builder.call
    .where("organizationId", "=", ctx.orgId)
    .where("recapSharedById", "=", ctx.memberId)
    .where("recapShareToken", "IS NOT", null)
    .where("recapSharedAt", "IS NOT", null)
    .whereExists("team", hasAccess(ctx))
    .related("team");

export const publicLinkQueries = {
  forSource: defineQuery(
    Schema.Struct({
      kind: Schema.Literal(
        "post",
        "decision",
        "passport",
        "chatMessage",
        "chatConversation",
        "story",
      ),
      sourceId: Schema.String,
    }),
    ({ args: { kind, sourceId }, ctx }) => {
      const links = builder.publicLink
        .where("organizationId", "=", ctx.orgId)
        .where("kind", "=", kind)
        .related("createdBy", (member) => member.related("user"))
        .related("team", (team) => team.whereExists("teamMembers", isTeamMember(ctx)));

      return Match.value(kind).pipe(
        Match.when("passport", () =>
          links
            .where("passportMemberId", "=", sourceId)
            .where("passportMemberId", "=", ctx.memberId)
            .one(),
        ),
        Match.whenOr("post", "decision", "chatConversation", () =>
          links.where("postId", "=", sourceId).whereExists("team", hasAccess(ctx)).one(),
        ),
        Match.when("chatMessage", () =>
          links.where("messageId", "=", sourceId).whereExists("team", hasAccess(ctx)).one(),
        ),
        Match.when("story", () =>
          links
            .where("storyId", "=", sourceId)
            .whereExists("story", readableNarrowedStory(ctx))
            .one(),
        ),
        Match.exhaustive,
      );
    },
  ),
  circleLinks: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.publicLink
      .where("organizationId", "=", ctx.orgId)
      .where("teamId", "=", teamId)
      .where("kind", "IN", [...CIRCLE_MARKER_KINDS])
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  ),
  circleRole: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    isTeamMember(ctx)(builder.teamMember.where("teamId", "=", teamId)).one(),
  ),
  forChat: defineQuery(
    Schema.Struct({ conversationId: Schema.String }),
    ({ args: { conversationId }, ctx }) =>
      accessibleAgentConversationById(
        ctx,
        conversationId,
      )(builder.memberAgentConversation)
        .where("parentId", "IS", null)
        .related("publicLink", (link) =>
          link
            .where("organizationId", "=", ctx.orgId)
            .related("createdBy", (member) => member.related("user")),
        )
        .one(),
  ),
  myLinks: defineQuery(LinkPageArgs, ({ args: { limit, dir, start }, ctx }) =>
    paginate(myLinks(ctx), { limit, dir, start, orderBy: "snapshotAt" }),
  ),
  myLink: defineQuery(RowIdArgs, ({ args: { id }, ctx }) =>
    myLinks(ctx).where("id", "=", id).one(),
  ),
  workspaceLinks: defineQuery(LinkPageArgs, ({ args: { limit, dir, start }, ctx }) =>
    paginate(workspaceLinks(ctx), { limit, dir, start, orderBy: "snapshotAt" }),
  ),
  workspaceLink: defineQuery(RowIdArgs, ({ args: { id }, ctx }) =>
    workspaceLinks(ctx).where("id", "=", id).one(),
  ),
  myRecaps: defineQuery(RecapPageArgs, ({ args: { limit, dir, start }, ctx }) =>
    paginate(myRecaps(ctx), { limit, dir, start, orderBy: "recapSharedAt" }),
  ),
  myRecap: defineQuery(RowIdArgs, ({ args: { id }, ctx }) =>
    myRecaps(ctx).where("id", "=", id).one(),
  ),
};
