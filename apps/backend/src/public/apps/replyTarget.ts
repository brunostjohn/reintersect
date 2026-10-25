import type { AppReachCircle } from "@reintersect/effect/services";
import type { AppReplyInstall, AppReplyTarget, AppReplyTargetRequest } from "./types";
import { ReintersectAppCircleNotFoundError } from "@reintersect/api/apps";
import {
  ReintersectApiConversationNotFoundError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
} from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { appInstallReachesCircle } from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Match, Option } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { type AppChatSurfaceCircle, appChatSurfaceActive } from "./chatSurface";

const TEAM_SELECT = {
  id: true,
  orgId: true,
  kind: true,
  visibility: true,
  external: true,
  connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
} as const;

const POST_SELECT = {
  id: true,
  teamId: true,
  appStreamId: true,
  mergedIntoPostId: true,
  promotedAt: true,
  team: { select: TEAM_SELECT },
} as const;

interface TargetCircle extends AppReachCircle, AppChatSurfaceCircle {}

interface PostPlacement {
  readonly id: string;
  readonly teamId: string;
  readonly appStreamId: string | null;
  readonly mergedIntoPostId: string | null;
  readonly promotedAt: Date | null;
  readonly team: TargetCircle;
}

const conversationNotFound = (conversationId: string) =>
  new ReintersectApiConversationNotFoundError({
    ...reintersectApiErrorFields("The conversation does not exist or cannot take app replies.", [
      "conversationId",
    ]),
    conversationId,
  });

const replyNotFound = (replyId: string) =>
  new ReintersectApiReplyNotFoundError({
    ...reintersectApiErrorFields("The reply does not exist or cannot take app replies.", [
      "replyTo",
    ]),
    replyId,
  });

const circleNotFound = (circleId: string) =>
  new ReintersectAppCircleNotFoundError({
    ...reintersectApiErrorFields("The circle does not exist or cannot take app messages.", [
      "circleId",
    ]),
    circleIds: [circleId],
  });

const countsInFeed = (post: PostPlacement) => post.appStreamId === null || post.promotedAt !== null;

interface ReachableOptions<E> {
  readonly install: AppReplyInstall;
  readonly circle: TargetCircle | null;
  readonly missing: () => E;
}

const requireWritableCircle = Effect.fn("appReplies.requireWritableCircle")(function* <E>({
  install,
  circle,
  missing,
}: ReachableOptions<E>) {
  if (circle === null) return yield* Effect.fail(missing());

  const reaches = yield* appInstallReachesCircle({ installId: install.installId, circle });

  if (!reaches) return yield* Effect.fail(missing());

  yield* assertCircleWritableViaPrisma(circle.id).pipe(
    Effect.catchTags({ ConnectCircleReadOnlyError: () => Effect.fail(missing()) }),
  );

  return circle;
});

const conversationTarget = Effect.fn("appReplies.conversationTarget")(function* (
  install: AppReplyInstall,
  conversationId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findFirst({
    where: { id: conversationId, team: { orgId: install.workspaceId } },
    select: POST_SELECT,
  });
  const missing = () => conversationNotFound(conversationId);

  const placed = yield* Option.fromNullable(post).pipe(
    Option.filter(({ mergedIntoPostId }) => mergedIntoPostId === null),
    Effect.orElseFail(missing),
  );

  yield* requireWritableCircle({ install, circle: placed.team, missing });

  const chat = yield* appChatSurfaceActive({ install, circle: placed.team });

  return Match.value(chat).pipe(
    Match.withReturnType<AppReplyTarget>(),
    Match.when(true, () => ({
      kind: "chat",
      teamId: placed.teamId,
      postId: placed.id,
      countsInFeed: countsInFeed(placed),
      replyToMessageId: null,
    })),
    Match.orElse(() => ({
      kind: "board",
      teamId: placed.teamId,
      postId: placed.id,
      countsInFeed: countsInFeed(placed),
      parent: Option.none(),
    })),
  );
});

const replyTarget = Effect.fn("appReplies.replyTarget")(function* (
  install: AppReplyInstall,
  replyId: string,
) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      id: replyId,
      uploadStaged: false,
      OR: [
        { post: { team: { orgId: install.workspaceId } } },
        { postId: null, team: { orgId: install.workspaceId } },
      ],
    },
    select: {
      id: true,
      createdAt: true,
      internal: true,
      repliesToId: true,
      team: { select: TEAM_SELECT },
      post: { select: POST_SELECT },
    },
  });
  const missing = () => replyNotFound(replyId);
  const circle = reply?.post?.team ?? reply?.team ?? null;

  const writable = yield* requireWritableCircle({ install, circle, missing });
  const found = yield* Option.fromNullable(reply).pipe(Effect.orElseFail(missing));

  if (yield* appChatSurfaceActive({ install, circle: writable })) {
    return {
      kind: "chat",
      teamId: writable.id,
      postId: found.post?.id ?? null,
      countsInFeed: found.post === null || countsInFeed(found.post),
      replyToMessageId: found.id,
    } satisfies AppReplyTarget;
  }

  const post = yield* Option.fromNullable(found.post).pipe(Effect.orElseFail(missing));

  if (found.repliesToId !== null) {
    return yield* new ReintersectApiReplyNestingLimitError({
      ...reintersectApiErrorFields("Replies may only be nested one level deep.", ["replyTo"]),
      parentReplyId: replyId,
    });
  }

  return {
    kind: "board",
    teamId: post.teamId,
    postId: post.id,
    countsInFeed: countsInFeed(post),
    parent: Option.some({ id: found.id, createdAt: found.createdAt, internal: found.internal }),
  } satisfies AppReplyTarget;
});

const circleTarget = Effect.fn("appReplies.circleTarget")(function* (
  install: AppReplyInstall,
  circleId: string,
) {
  const db = yield* PrismaService;

  const team = yield* db.team.findFirst({
    where: { id: circleId, orgId: install.workspaceId },
    select: TEAM_SELECT,
  });
  const missing = () => circleNotFound(circleId);
  const circle = yield* requireWritableCircle({ install, circle: team, missing });

  if (!(yield* appChatSurfaceActive({ install, circle }))) return yield* missing();

  return {
    kind: "chat",
    teamId: circle.id,
    postId: null,
    countsInFeed: true,
    replyToMessageId: null,
  } satisfies AppReplyTarget;
});

export const resolveAppReplyTarget = (install: AppReplyInstall, payload: AppReplyTargetRequest) =>
  Match.value(payload).pipe(
    Match.when({ replyTo: Match.string }, ({ replyTo }) => replyTarget(install, replyTo)),
    Match.when({ circleId: Match.string }, ({ circleId }) => circleTarget(install, circleId)),
    Match.orElse(({ conversationId }) => conversationTarget(install, conversationId)),
  );
