import type { JSONContent } from "@tiptap/core";
import type { CircleAgentRosterMember } from "./contextTypes";
import type { UnpromptedDetection } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl, conversationTitleText } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { personLabel } from "#ai/execute/text";
import { UnpromptedDetectionSchema } from "./unpromptedTypes";

export interface LoadedDetection {
  readonly detection: UnpromptedDetection;
  readonly detectedAt: Date;
}

interface LoadDetectionOptions {
  readonly detectionId: string;
  readonly teamIds: ReadonlyArray<string>;
}

export const loadUnpromptedDetection = Effect.fn("circleAgent.unprompted.detection")(function* ({
  detectionId,
  teamIds,
}: LoadDetectionOptions) {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.findFirst({
    where: { id: detectionId, teamId: { in: [...teamIds] } },
    select: { output: true, createdAt: true },
  });
  const loaded = Option.flatMap(Option.fromNullable(row), ({ output, createdAt }) =>
    Option.map(
      Schema.decodeUnknownOption(UnpromptedDetectionSchema)(output),
      (detection): LoadedDetection => ({ detection, detectedAt: createdAt }),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.detection_id": detectionId,
    "circle_agent.detection_found": row !== null,
    "circle_agent.detection_decoded": Option.isSome(loaded),
  });

  return loaded;
});

interface MemberIdsOptions {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadNamedMembers = Effect.fn("circleAgent.unprompted.namedMembers")(function* ({
  organizationId,
  memberIds,
}: MemberIdsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.member.findMany({
    where: { id: { in: [...memberIds] }, organizationId, deactivated: false },
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
  });

  return Array.filterMap(memberIds, (memberId) =>
    Option.map(
      Array.findFirst(rows, ({ id }) => id === memberId),
      ({ id, user }): CircleAgentRosterMember => ({ memberId: id, name: personLabel(user) }),
    ),
  );
});

export const loadJoinedMembers = Effect.fn("circleAgent.unprompted.joinedMembers")(function* (
  circleId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMember.findMany({
    where: {
      teamId: circleId,
      disabled: false,
      joinedAt: { not: null },
      member: { deactivated: false },
    },
    select: {
      member: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
    },
  });

  return Array.map(
    rows,
    ({ member }): CircleAgentRosterMember => ({
      memberId: member.id,
      name: personLabel(member.user),
    }),
  );
});

interface ConversationRefOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly allowedCircleIds: ReadonlyArray<string>;
}

export const loadConversationRefs = Effect.fn("circleAgent.unprompted.conversationRefs")(
  function* ({ postIds, allowedCircleIds }: ConversationRefOptions) {
    const db = yield* PrismaService;

    const rows = yield* db.teamMessageBoardPost.findMany({
      where: { id: { in: [...postIds] }, teamId: { in: [...allowedCircleIds] } },
      select: {
        id: true,
        title: true,
        aiGeneratedTitle: true,
        team: { select: { id: true, name: true, slug: true } },
      },
    });

    return Array.filterMap(postIds, (postId) =>
      Option.map(
        Array.findFirst(rows, ({ id }) => id === postId),
        ({ id, title, aiGeneratedTitle, team }) => ({
          postId: id,
          teamId: team.id,
          circleName: team.name,
          title: pipe(
            conversationTitleText({
              written: agentDocToMarkdown(title as JSONContent),
              machine: aiGeneratedTitle,
            }),
            Option.getOrElse(() => team.name),
          ),
          permalink: getConversationPermalink({ origin: appUrl, postId: id, teamSlug: team.slug }),
        }),
      ),
    );
  },
);

export type ConversationRef = Effect.Effect.Success<
  ReturnType<typeof loadConversationRefs>
>[number];

interface LoadRoutineOptions {
  readonly routineId: string;
  readonly circleId: string;
}

export const loadRoutineBrief = Effect.fn("circleAgent.unprompted.routine")(function* ({
  routineId,
  circleId,
}: LoadRoutineOptions) {
  const db = yield* PrismaService;

  const row = yield* db.circleAgentRoutine.findFirst({
    where: { id: routineId, teamId: circleId, status: "active" },
    select: { title: true, instruction: true },
  });

  return Option.fromNullable(row);
});

interface LoadWatchOptions {
  readonly watchId: string;
  readonly circleId: string;
  readonly hitIds: ReadonlyArray<string>;
}

export const loadWatchMatches = Effect.fn("circleAgent.unprompted.watch")(function* ({
  watchId,
  circleId,
  hitIds,
}: LoadWatchOptions) {
  const db = yield* PrismaService;

  const watch = yield* db.circleAgentWatch.findFirst({
    where: { id: watchId, teamId: circleId, status: "active" },
    select: {
      topic: true,
      description: true,
      hits: { where: { id: { in: [...hitIds] } }, select: { postId: true } },
    },
  });

  return Option.fromNullable(watch);
});
