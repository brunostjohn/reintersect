import type { Prisma } from "@reintersect/database/generatedClient";
import { HttpApiError } from "@effect/platform";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema";
import { Effect, Match, Option, Predicate, pipe } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { DbError } from "#errors/index";
import { readCachedVerdict } from "#passport/cache";
import { passportEnabled } from "#passport/flag";
import { countPublicMessages } from "#publicLinks/snapshot/chatRows";

const LIVE_CIRCLE_SELECT = {
  name: true,
  emoji: true,
  external: true,
  connectPeer: { select: { id: true } },
} satisfies Prisma.TeamSelect;

export const LIVE_LINK_SELECT = {
  id: true,
  kind: true,
  token: true,
  organizationId: true,
  createdById: true,
  passportMemberId: true,
  teamId: true,
  shape: true,
  includeReplies: true,
  title: true,
  snapshotAt: true,
  organization: { select: { name: true, logo: true, publicLinksEnabled: true } },
  createdBy: {
    select: {
      userId: true,
      deactivated: true,
      user: {
        select: { firstName: true, lastName: true, name: true, image: true, email: true },
      },
    },
  },
  post: {
    select: {
      id: true,
      teamId: true,
      currentDecisionId: true,
      fromChat: true,
      mergedIntoPostId: true,
      team: { select: LIVE_CIRCLE_SELECT },
    },
  },
  message: {
    select: {
      id: true,
      teamId: true,
      internal: true,
      repliesTo: { select: { internal: true } },
      team: { select: LIVE_CIRCLE_SELECT },
    },
  },
  agentConversation: { select: { id: true, memberId: true, deletedAt: true } },
  story: {
    select: {
      id: true,
      emoji: true,
      audienceKind: true,
      audienceTeamId: true,
      audiencePairAId: true,
      audiencePairBId: true,
      audienceAgentConversationId: true,
      audienceMemberId: true,
      dismissedAt: true,
      mergedIntoStoryId: true,
      archivedAt: true,
      audienceTeam: { select: LIVE_CIRCLE_SELECT },
      audienceAgentConversation: { select: { memberId: true } },
    },
  },
} satisfies Prisma.PublicLinkSelect;

export type LiveLink = Prisma.PublicLinkGetPayload<{ select: typeof LIVE_LINK_SELECT }>;

const linkFailure = () => new DbError({ message: "Failed to load the public link" });

const ownerCanReadChat = (link: LiveLink) =>
  link.agentConversation?.memberId === link.createdById &&
  link.agentConversation.deletedAt === null;

const bearerStillHasPassport = Effect.fn("publicLinks.bearerStillHasPassport")(function* (
  link: LiveLink,
) {
  if (link.passportMemberId !== link.createdById) return false;

  const enabled = yield* passportEnabled({
    org: { id: link.organizationId },
    user: { id: link.createdBy.userId, email: link.createdBy.user.email },
  });

  if (!enabled) return false;

  const verdict = yield* readCachedVerdict({
    memberId: link.createdById,
    orgId: link.organizationId,
    userId: link.createdBy.userId,
  });

  yield* Effect.annotateCurrentSpan("publicLink.passport.verdict_cached", Option.isSome(verdict));

  return Option.getOrElse(verdict, () => true);
});

interface SharerCanReadCircleOptions {
  readonly link: LiveLink;
  readonly teamId: string;
  readonly team: Prisma.TeamGetPayload<{ select: typeof LIVE_CIRCLE_SELECT }>;
}

const sharerCanReadCircle = Effect.fn("publicLinks.sharerCanReadCircle")(function* ({
  link,
  teamId,
  team,
}: SharerCanReadCircleOptions) {
  const db = yield* PrismaService;

  if (team.external || team.connectPeer !== null) return false;

  const readable = yield* db.team
    .count({
      where: {
        AND: [
          { id: teamId },
          teamAccessibleBy({
            memberId: link.createdById,
            orgId: link.organizationId,
            userId: link.createdBy.userId,
          }),
        ],
      },
    })
    .pipe(Effect.mapError(linkFailure));

  return readable > 0;
});

const sharerCanReadPost = (link: LiveLink) =>
  pipe(
    Option.fromNullable(link.post),
    Option.filter(
      ({ currentDecisionId }) => link.kind !== "decision" || currentDecisionId !== null,
    ),
    Option.filter(
      ({ mergedIntoPostId }) => link.kind !== "chatConversation" || mergedIntoPostId === null,
    ),
    Option.match({
      onNone: () => Effect.succeed(false),
      onSome: ({ teamId, team }) => sharerCanReadCircle({ link, teamId, team }),
    }),
  );

const conversationHasPublicMessages = (link: LiveLink) =>
  pipe(
    Option.fromNullable(link.post),
    Option.filter(({ fromChat }) => fromChat),
    Option.match({
      onNone: () => Effect.succeed(true),
      onSome: ({ id }) => Effect.map(countPublicMessages(id), (count) => count > 0),
    }),
  );

const sharerCanReadSharedPost = (link: LiveLink) =>
  Effect.if(sharerCanReadPost(link), {
    onTrue: () => conversationHasPublicMessages(link),
    onFalse: () => Effect.succeed(false),
  });

const sharerCanReadMessage = (link: LiveLink) =>
  pipe(
    Option.fromNullable(link.message),
    Option.filter(({ internal, repliesTo }) => !internal && repliesTo?.internal !== true),
    Option.flatMap(({ teamId, team }) =>
      Option.all({ teamId: Option.fromNullable(teamId), team: Option.fromNullable(team) }),
    ),
    Option.match({
      onNone: () => Effect.succeed(false),
      onSome: ({ teamId, team }) => sharerCanReadCircle({ link, teamId, team }),
    }),
  );

type LiveStory = NonNullable<LiveLink["story"]>;

interface OpenStoryOptions {
  readonly story: LiveStory;
  readonly sharerId: string;
}

const openToSharer = ({ story, sharerId }: OpenStoryOptions) =>
  story.dismissedAt === null &&
  story.mergedIntoStoryId === null &&
  story.archivedAt === null &&
  story.audienceKind !== "pair" &&
  (story.audienceKind !== "agentChat" || story.audienceAgentConversation?.memberId === sharerId) &&
  !(
    story.audienceTeam?.external === true ||
    Predicate.isNotNullable(story.audienceTeam?.connectPeer)
  );

const sharerCanReadStory = Effect.fn("publicLinks.sharerCanReadStory")(function* (link: LiveLink) {
  const access = yield* StoryAccess;

  const story = Option.filter(Option.fromNullable(link.story), (candidate) =>
    openToSharer({ story: candidate, sharerId: link.createdById }),
  );

  if (Option.isNone(story)) return false;

  return yield* access
    .canOpen({
      session: {
        memberId: link.createdById,
        orgId: link.organizationId,
        userId: link.createdBy.userId,
      },
      storyId: story.value.id,
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("StoryNotFoundError", () => Effect.succeed(false)),
      Effect.mapError(linkFailure),
    );
});

const sharerCanRead = (link: LiveLink) =>
  Match.value(link.kind).pipe(
    Match.when("agentChat", () => Effect.succeed(ownerCanReadChat(link))),
    Match.when("passport", () => bearerStillHasPassport(link)),
    Match.whenOr("post", "decision", "chatConversation", () => sharerCanReadSharedPost(link)),
    Match.when("chatMessage", () => sharerCanReadMessage(link)),
    Match.when("story", () => sharerCanReadStory(link)),
    Match.exhaustive,
  );

export const isLiveReferenceTarget = (link: LiveLink) =>
  Effect.if(link.organization.publicLinksEnabled && !link.createdBy.deactivated, {
    onTrue: () =>
      Match.value(link.kind).pipe(
        Match.when("agentChat", () => Effect.succeed(ownerCanReadChat(link))),
        Match.whenOr("post", "decision", "chatConversation", () => sharerCanReadSharedPost(link)),
        Match.orElse(() => Effect.succeed(false)),
      ),
    onFalse: () => Effect.succeed(false),
  });

export const resolveLiveLink = Effect.fn("publicLinks.resolveLiveLink")(function* (token: string) {
  const db = yield* PrismaService;

  if (!isPublicLinkTokenShape(token)) return yield* new PublicLinkUnavailableError();

  const link = yield* db.publicLink.findUnique({ where: { token }, select: LIVE_LINK_SELECT }).pipe(
    Effect.mapError(linkFailure),
    Effect.flatMap(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(new PublicLinkUnavailableError())),
  );

  yield* Effect.annotateCurrentSpan({ "publicLink.id": link.id, "publicLink.kind": link.kind });

  if (!link.organization.publicLinksEnabled || link.createdBy.deactivated) {
    return yield* new PublicLinkUnavailableError();
  }

  const readable = yield* sharerCanRead(link);

  if (!readable) return yield* new PublicLinkUnavailableError();

  return link;
});

export interface RequireCurrentSnapshotOptions<S extends { readonly token: string }> {
  readonly token: string;
  readonly snapshot: S | null;
}

export const requireCurrentSnapshot = <S extends { readonly token: string }>({
  token,
  snapshot,
}: RequireCurrentSnapshotOptions<S>) =>
  pipe(
    Option.fromNullable(snapshot),
    Option.filter((row) => row.token === token),
    Effect.orElseFail(() => new HttpApiError.ServiceUnavailable()),
  );
