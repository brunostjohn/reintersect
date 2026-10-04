import type { Prisma } from "@reintersect/database";
import type { ReferenceContextDecisionInput } from "#referenceContext/pipeline";
import type { ReferenceContextBody, ReferenceContextRecordInput } from "#referenceContext/types";
import { PrismaService } from "@reintersect/database";
import {
  parseReintersectAgentRef,
  parseReintersectCallRef,
  parseReintersectDecisionRef,
  parseReintersectPostRef,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import { referenceContextRevision, WebPages } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { referenceContextHostKey } from "#exports/memorySync";
import { referenceContextDailyCap } from "#referenceContext/config";
import { connectedLinkedRecord, referenceNodeTitle } from "#referenceContext/connected";
import { gatherContextMemory } from "#referenceContext/memoryContext";
import { renderContextTranscript } from "#referenceContext/transcript";
import { connectedCirclePeerId, hostCrossesConnection } from "#services/connectedCircles";

const WORKSPACE_CAP_WINDOW = Duration.hours(24);

const ISO_DAY_LENGTH = 10;

export const REFERENCE_RECORD_SELECT = {
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
  goneAt: true,
  webPageId: true,
  webPage: { select: { contentHash: true } },
} satisfies Prisma.ConnectorResourceSelect;

export type ReferenceRecordRevisionSource = Pick<
  Prisma.ConnectorResourceGetPayload<{ select: typeof REFERENCE_RECORD_SELECT }>,
  "description" | "details" | "state" | "title" | "webPage"
>;

export const referenceRecordRevision = (record: ReferenceRecordRevisionSource) =>
  referenceContextRevision({
    title: record.title,
    description: record.description,
    state: record.state,
    details: record.details,
    bodyRevision: record.webPage?.contentHash ?? null,
  });

type LinkedRecord = NonNullable<ReferenceContextRecordInput["linked"]>;

const linkedRecord = Effect.fn("referenceContext.load.linked")(function* (externalRef: string) {
  const db = yield* PrismaService;

  const inPost = Option.map(parseReintersectPostRef(externalRef), (id) =>
    db.teamMessageBoardPost
      .findUnique({ where: { id }, select: { teamId: true } })
      .pipe(
        Effect.map(
          (post): LinkedRecord => ({ sharedWithTeamIds: [], teamId: post?.teamId ?? null }),
        ),
      ),
  );
  const inDecision = Option.map(parseReintersectDecisionRef(externalRef), (id) =>
    db.teamMessageBoardPostDecision
      .findUnique({ where: { id }, select: { post: { select: { teamId: true } } } })
      .pipe(
        Effect.map(
          (decision): LinkedRecord => ({
            sharedWithTeamIds: [],
            teamId: decision?.post.teamId ?? null,
          }),
        ),
      ),
  );
  const inAgentChat = Option.map(parseReintersectAgentRef(externalRef), (conversationId) =>
    db.sharedCircleToMemberAgentConversation
      .findMany({ where: { conversationId }, select: { teamId: true } })
      .pipe(
        Effect.map(
          (shares): LinkedRecord => ({
            sharedWithTeamIds: Array.map(shares, ({ teamId }) => teamId),
            teamId: null,
          }),
        ),
      ),
  );

  const inCall = Option.map(parseReintersectCallRef(externalRef), (id) =>
    db.call
      .findUnique({ where: { id }, select: { teamId: true } })
      .pipe(
        Effect.map(
          (call): LinkedRecord => ({ sharedWithTeamIds: [], teamId: call?.teamId ?? null }),
        ),
      ),
  );

  return yield* Effect.transposeOption(
    Option.firstSomeOf([inPost, inDecision, inAgentChat, inCall]),
  );
});

const recordBody = Effect.fn("referenceContext.load.body")(function* (webPageId: string | null) {
  const webPages = yield* WebPages;

  if (webPageId === null) return Option.none<ReferenceContextBody>();

  const content = yield* webPages.readContent(webPageId);

  return Option.map(content, ({ source, text }): ReferenceContextBody => ({ source, text }));
});

const HOST_AUTHOR_SELECT = {
  member: { select: { id: true, userId: true } },
} satisfies Prisma.ActorSelect;

type HostAuthor = Prisma.ActorGetPayload<{ select: typeof HOST_AUTHOR_SELECT }>;

const memberOf = (author: HostAuthor) =>
  Option.map(Option.fromNullable(author.member), ({ id, userId }) => ({ memberId: id, userId }));

interface HostAuthorMemberOptions {
  readonly commentId: string | null;
  readonly postAuthor: HostAuthor;
}

const hostAuthorMember = Effect.fn("referenceContext.load.hostAuthor")(function* ({
  commentId,
  postAuthor,
}: HostAuthorMemberOptions) {
  const db = yield* PrismaService;

  if (commentId === null) return memberOf(postAuthor);

  const comment = yield* db.teamMessageBoardPostComment
    .findUnique({ where: { id: commentId }, select: { author: { select: HOST_AUTHOR_SELECT } } })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(comment, ({ author }) => memberOf(author));
});

export interface LoadReferenceContextOptions {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly postId: string;
}

export const loadReferenceContext = Effect.fn("referenceContext.load")(function* ({
  commentId,
  externalRef,
  postId,
}: LoadReferenceContextOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const dailyCap = yield* referenceContextDailyCap;
  const hostKey = referenceContextHostKey(commentId);
  const post = yield* db.teamMessageBoardPost
    .findUnique({
      where: { id: postId },
      select: {
        author: { select: HOST_AUTHOR_SELECT },
        team: { select: { id: true, name: true, orgId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(post)) return Option.none<ReferenceContextDecisionInput>();

  const { team } = post.value;
  const hostAuthor = yield* hostAuthorMember({ commentId, postAuthor: post.value.author });

  if (Option.isNone(hostAuthor)) return Option.none<ReferenceContextDecisionInput>();

  const { memberId: authorId, userId: authorUserId } = hostAuthor.value;
  const circlePeerId = yield* connectedCirclePeerId(team.id);
  const hostCrosses = yield* Effect.if(Option.isSome(circlePeerId), {
    onTrue: () => hostCrossesConnection({ postId, commentId }),
    onFalse: () => Effect.succeed(false),
  });
  const connectedPeerId = Option.filter(circlePeerId, () => hostCrosses);
  const connected = Option.isSome(connectedPeerId);
  const record = yield* db.connectorResource
    .findUnique({
      where: { organizationId_externalRef: { organizationId: team.orgId, externalRef } },
      select: REFERENCE_RECORD_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));
  const rendered = yield* renderContextTranscript({ hostKey, postId, sharedOnly: connected });

  if (Option.isNone(record) || Option.isNone(rendered)) {
    return Option.none<ReferenceContextDecisionInput>();
  }

  const prior = yield* db.referenceContext.findUnique({
    where: { postId_hostKey_externalRef: { postId, hostKey, externalRef } },
    select: { attempts: true, reason: true, recordRevision: true, status: true },
  });
  const generatedCount = yield* db.referenceContext.count({
    where: { postId, generatedAt: { not: null }, NOT: { hostKey, externalRef } },
  });
  const generatedLast24h = yield* db.referenceContext.count({
    where: {
      organizationId: team.orgId,
      generatedAt: { gte: new Date(now - Duration.toMillis(WORKSPACE_CAP_WINDOW)) },
    },
  });
  const body = yield* recordBody(record.value.webPageId);
  const linked = yield* Option.match(connectedPeerId, {
    onNone: () => linkedRecord(externalRef),
    onSome: (hostPeerId) =>
      Effect.asSome(connectedLinkedRecord({ externalRef, hostPeerId, teamId: team.id })),
  });
  const memory = yield* gatherContextMemory({
    authorMemberId: authorId,
    connectedPeerId,
    organizationId: team.orgId,
    record: { externalRef, title: record.value.title, url: record.value.url },
    teamId: team.id,
    threadHead: rendered.value.transcript,
    userId: authorUserId,
  });

  return Option.some<ReferenceContextDecisionInput>({
    body,
    currentRevision: referenceRecordRevision(record.value),
    dailyCap,
    details: Option.getOrUndefined(referenceDetailsOfRecord(record.value)),
    generatedCount,
    generatedLast24h,
    host: {
      authorMemberId: authorId,
      authorUserId,
      circleName: team.name,
      commentId,
      connected,
      hostKey,
      organizationId: team.orgId,
      postId,
      teamId: team.id,
    },
    linked: Option.getOrUndefined(linked),
    memory,
    nodeTitle: connected
      ? referenceNodeTitle({ content: rendered.value.hostContent, externalRef })
      : null,
    prior,
    prose: rendered.value.prose,
    record: record.value,
    today: new Date(now).toISOString().slice(0, ISO_DAY_LENGTH),
    transcript: rendered.value.transcript,
  });
});
