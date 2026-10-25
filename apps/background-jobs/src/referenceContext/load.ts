import type { Prisma } from "@reintersect/database";
import type {
  LoadedReferenceContext,
  ReferenceContextBody,
  ReferenceContextHostRow,
  ReferenceContextRecordInput,
} from "#referenceContext/types";
import { PrismaService } from "@reintersect/database";
import {
  parseReintersectAgentRef,
  parseReintersectCallRef,
  parseReintersectDecisionRef,
  parseReintersectMessageRef,
  parseReintersectPostRef,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import {
  ReintersectReferences,
  referenceContextRevision,
  WebPages,
} from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { conversationsHaveDiscordContent } from "#ai/discordPrivacy";
import { referenceContextHostKey } from "#exports/memorySync";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { renderChatWindow } from "#referenceContext/chatWindow";
import { referenceContextDailyCap } from "#referenceContext/config";
import { connectedLinkedRecord, referenceNodeTitle } from "#referenceContext/connected";
import {
  loadReferenceContextHost,
  referenceContextCapWhere,
  referenceContextWhere,
} from "#referenceContext/host";
import { gatherContextMemory } from "#referenceContext/memoryContext";
import { renderContextTranscript } from "#referenceContext/transcript";
import {
  chatMessageCrossesConnection,
  connectedCirclePeerId,
  hostCrossesConnection,
} from "#services/connectedCircles";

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
  const inMessage = Option.map(parseReintersectMessageRef(externalRef), (id) =>
    db.teamMessageBoardPostComment
      .findFirst({
        where: { ...PUBLISHED_COMMENT, id, internal: false, streamEntry: { isNot: null } },
        select: { teamId: true },
      })
      .pipe(
        Effect.map(
          (message): LinkedRecord => ({ sharedWithTeamIds: [], teamId: message?.teamId ?? null }),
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
    Option.firstSomeOf([inPost, inMessage, inDecision, inAgentChat, inCall]),
  );
});

const recordBody = Effect.fn("referenceContext.load.body")(function* (webPageId: string | null) {
  const webPages = yield* WebPages;

  if (webPageId === null) return Option.none<ReferenceContextBody>();

  const content = yield* webPages.readContent(webPageId);

  return Option.map(content, ({ source, text }): ReferenceContextBody => ({ source, text }));
});

export interface LoadReferenceContextOptions {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly postId: string | null;
}

interface RenderHostTranscriptOptions {
  readonly host: ReferenceContextHostRow;
  readonly sharedOnly: boolean;
}

const renderHostTranscript = ({ host, sharedOnly }: RenderHostTranscriptOptions) =>
  host.kind === "chat"
    ? renderChatWindow({ commentId: host.commentId, sharedOnly })
    : Effect.zipWith(
        renderContextTranscript({
          hostKey: referenceContextHostKey(host.commentId),
          postId: host.postId,
          sharedOnly,
        }),
        conversationsHaveDiscordContent([host.postId]),
        (rendered, discordContent) =>
          Option.map(rendered, (transcript) => ({ ...transcript, discordContent })),
      );

export const loadReferenceContext = Effect.fn("referenceContext.load")(function* ({
  commentId,
  externalRef,
  postId,
}: LoadReferenceContextOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const dailyCap = yield* referenceContextDailyCap;
  const hostKey = referenceContextHostKey(commentId);
  const loadedHost = yield* loadReferenceContextHost({ commentId, postId });

  if (Option.isNone(loadedHost)) return Option.none<LoadedReferenceContext>();

  const host = loadedHost.value;
  const { team } = host;
  const circlePeerId = yield* connectedCirclePeerId(team.id);
  const hostCrosses = yield* Effect.if(Option.isSome(circlePeerId), {
    onTrue: () =>
      host.kind === "chat"
        ? chatMessageCrossesConnection(host.commentId)
        : hostCrossesConnection({ postId: host.postId, commentId }),
    onFalse: () => Effect.succeed(false),
  });
  const connectedPeerId = Option.filter(circlePeerId, () => hostCrosses);
  const connected = Option.isSome(connectedPeerId);
  const record = yield* db.connectorResource
    .findUnique({
      where: { organizationId_externalRef: { organizationId: team.orgId, externalRef } },
      select: { ...REFERENCE_RECORD_SELECT, restricted: true },
    })
    .pipe(
      Effect.map((row) => Option.filter(Option.fromNullable(row), ({ restricted }) => !restricted)),
    );
  const rendered = yield* renderHostTranscript({ host, sharedOnly: connected });

  if (Option.isNone(record) || Option.isNone(rendered)) {
    return Option.none<LoadedReferenceContext>();
  }

  const where = referenceContextWhere(host, externalRef);
  const prior = yield* db.referenceContext.findUnique({
    where,
    select: { attempts: true, reason: true, recordRevision: true, status: true },
  });
  const generatedCount = yield* db.referenceContext.count({
    where: {
      ...referenceContextCapWhere(host),
      generatedAt: { not: null },
      NOT: { hostKey, externalRef },
    },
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
  const details = yield* Effect.transposeMapOption(
    referenceDetailsOfRecord(record.value),
    (stored) => {
      if (
        stored.provider !== "reintersect" ||
        stored.kind !== "message" ||
        !Option.exists(linked, ({ teamId }) => teamId === team.id)
      )
        return Effect.succeed(stored);

      return Effect.gen(function* () {
        const references = yield* ReintersectReferences;

        return yield* references
          .resolve({
            orgId: team.orgId,
            session: {
              memberId: host.authorMemberId,
              userId: host.authorUserId,
              orgId: team.orgId,
            },
            target: {
              provider: "reintersect",
              kind: "message",
              identifier: stored.identifier,
              url: stored.url,
            },
          })
          .pipe(Effect.catchTag("ExternalReferenceNotFound", () => Effect.succeed(stored)));
      });
    },
  );
  const currentRevision = Option.isSome(parseReintersectMessageRef(externalRef))
    ? referenceContextRevision({
        ...record.value,
        bodyRevision: JSON.stringify(Option.getOrNull(details)),
      })
    : referenceRecordRevision(record.value);
  const memory = yield* gatherContextMemory({
    authorMemberId: host.authorMemberId,
    connectedPeerId,
    organizationId: team.orgId,
    record: { externalRef, title: record.value.title, url: record.value.url },
    teamId: team.id,
    threadHead: rendered.value.transcript,
    userId: host.authorUserId,
  });

  return Option.some<LoadedReferenceContext>({
    body,
    currentRevision,
    dailyCap,
    details: Option.getOrUndefined(details),
    discordContent: rendered.value.discordContent,
    generatedCount,
    generatedLast24h,
    host: {
      authorMemberId: host.authorMemberId,
      authorUserId: host.authorUserId,
      circleName: team.name,
      commentId,
      connected,
      hostKey,
      organizationId: team.orgId,
      postId: host.postId,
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
    transcriptMessageIds: rendered.value.messageIds,
    where,
  });
});
