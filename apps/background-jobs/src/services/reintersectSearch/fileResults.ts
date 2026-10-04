import type { Prisma, PrismaService } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { HydrateSearchResultsOptions } from "#services/reintersectSearch/results";
import type { ReintersectFileSearchResult } from "#services/reintersectSearch/types";
import { agentConversationAccessibleBy } from "@reintersect/database";
import {
  formatAssetPermalinkHash,
  formatReplyPermalinkHash,
  getAgentConversationPermalink,
  getConversationPermalink,
  videoMomentSearch,
} from "@reintersect/effect/schema";
import { filePreviewKind } from "@reintersect/effect/types";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe, Tuple } from "effect";
import { Audience, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { assetSourceOf } from "#assets/assetDocument";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import {
  bestPartsByFile,
  fileIdsOfHits,
  partPage,
  partStartMs,
} from "#services/reintersectSearch/fileHits";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";

const FILE_UPLOAD_SELECT = {
  id: true,
  fileName: true,
  locationId: true,
  mimeType: true,
  uploadLocation: true,
  agentConversationAttachment: {
    select: {
      assistantMessage: { select: { conversationId: true } },
      userMessage: { select: { conversationId: true } },
    },
  },
} as const;

type FileUploadRow = Prisma.FileUploadGetPayload<{ select: typeof FILE_UPLOAD_SELECT }>;

interface FilePlacement
  extends Pick<
    ReintersectFileSearchResult,
    "circle" | "conversationId" | "conversationTitle" | "source"
  > {
  readonly conversationUrl: string;
  readonly reply?: { readonly parentReplyId: string | null; readonly replyId: string };
}

const fileLocation = (upload: FileUploadRow) => {
  const source = assetSourceOf(upload);
  const message =
    upload.agentConversationAttachment?.userMessage ??
    upload.agentConversationAttachment?.assistantMessage;
  const id = source === "agent_conversation" ? message?.conversationId : upload.locationId;

  return source === undefined || id == null ? Option.none() : Option.some({ id, source });
};

type FileLocation = Option.Option.Value<ReturnType<typeof fileLocation>>;

const plainTitle = <Row extends { readonly title: unknown }>(row: Row) =>
  convertToPlainText("title", row.title as JSONContent).pipe(
    Effect.map((conversationTitle) => ({ ...row, conversationTitle })),
  );

export const makeFileResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateFiles")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSearchResultsOptions) {
    const audience = yield* ToolAudience;
    const sharedOnly = yield* sharedRepliesOnly;

    const fileIds = fileIdsOfHits(hits);

    if (!Array.isNonEmptyReadonlyArray(fileIds))
      return HashMap.empty<string, ReintersectFileSearchResult>();

    const uploads = yield* db.fileUpload.findMany({
      where: {
        id: { in: fileIds },
        member: { organizationId: subject.orgId },
        status: "Uploaded",
      },
      select: FILE_UPLOAD_SELECT,
    });
    const locatedUploads = Array.filterMap(uploads, (upload) =>
      Option.map(fileLocation(upload), (location) => ({ location, upload })),
    );
    const idsFor = (source: FileLocation["source"]) =>
      Array.filterMap(locatedUploads, ({ location }) =>
        location.source === source ? Option.some(location.id) : Option.none(),
      );

    const [posts, replies, agentConversations] = yield* Effect.all([
      db.teamMessageBoardPost
        .findMany({
          where: { id: { in: idsFor("post") }, team: activeCircleWhere(subject) },
          select: { id: true, teamId: true, title: true },
        })
        .pipe(Effect.flatMap((rows) => Effect.forEach(rows, plainTitle))),
      db.teamMessageBoardPostComment
        .findMany({
          where: {
            id: { in: idsFor("reply") },
            post: { team: activeCircleWhere(subject) },
            ...(sharedOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
          },
          select: {
            id: true,
            repliesToId: true,
            post: { select: { id: true, teamId: true, title: true } },
          },
        })
        .pipe(
          Effect.flatMap((rows) =>
            Effect.forEach(rows, (reply) =>
              plainTitle(reply.post).pipe(Effect.map((post) => ({ ...reply, post }))),
            ),
          ),
        ),
      db.memberAgentConversation.findMany({
        where: {
          ...agentConversationAccessibleBy(subject),
          id: { in: idsFor("agent_conversation") },
          organizationId: subject.orgId,
        },
        select: { id: true, title: true },
      }),
    ]);

    const agentConversationsById = byId(agentConversations);
    const circlesById = byId(circles);
    const hitsById = byId(Array.filter(hits, (hit) => hit._federation.indexUid === "assets"));
    const partsById = bestPartsByFile(hits);
    const postsById = byId(posts);
    const repliesById = byId(replies);

    const placement = ({ id, source }: FileLocation): Option.Option<FilePlacement> =>
      Match.value(source).pipe(
        Match.when("post", () =>
          pipe(
            HashMap.get(postsById, id),
            Option.flatMap((post) =>
              Option.map(HashMap.get(circlesById, post.teamId), (circle) => ({
                circle: circleContext(circle),
                conversationId: post.id,
                conversationTitle: post.conversationTitle,
                conversationUrl: getConversationPermalink({
                  origin: appUrl,
                  postId: post.id,
                  teamSlug: circle.slug,
                }),
                source,
              })),
            ),
          ),
        ),
        Match.when("reply", () =>
          pipe(
            HashMap.get(repliesById, id),
            Option.flatMap((reply) =>
              Option.map(HashMap.get(circlesById, reply.post.teamId), (circle) => ({
                circle: circleContext(circle),
                conversationId: reply.post.id,
                conversationTitle: reply.post.conversationTitle,
                conversationUrl: getConversationPermalink({
                  origin: appUrl,
                  postId: reply.post.id,
                  teamSlug: circle.slug,
                }),
                reply: { parentReplyId: reply.repliesToId, replyId: reply.id },
                source,
              })),
            ),
          ),
        ),
        Match.when("agent_conversation", () =>
          Option.map(HashMap.get(agentConversationsById, id), (conversation) => ({
            conversationId: conversation.id,
            conversationTitle: conversation.title,
            conversationUrl: getAgentConversationPermalink({
              conversationId: conversation.id,
              origin: appUrl,
            }),
            source,
          })),
        ),
        Match.exhaustive,
      );
    const admittedByAudience = ({ circle }: FilePlacement) =>
      Audience.$match(audience, {
        Caller: () => true,
        Circle: ({ allowedCircleIds }) =>
          circle !== undefined && allowedCircleIds.includes(circle.id),
      });

    return HashMap.fromIterable(
      Array.filterMap(locatedUploads, ({ location, upload }) => {
        const hit = Option.getOrUndefined(HashMap.get(hitsById, upload.id));
        const part = HashMap.get(partsById, upload.id);

        const admitted = Option.filter(placement(location), admittedByAudience);

        return Option.map(admitted, ({ conversationUrl, reply, ...place }) =>
          Tuple.make(upload.id, {
            ...place,
            ...Option.match(part, { onNone: () => ({}), onSome: (match) => ({ part: match }) }),
            kind: "file" as const,
            caption: hit?.caption?.trim() || null,
            excerpt: excerpt(
              hit?._formatted?.caption,
              hit?._formatted?.ocrText,
              hit?._formatted?.extractedText,
              hit?.caption,
              Option.getOrUndefined(part)?.excerpt,
            ),
            fileName: upload.fileName,
            id: upload.id,
            mediaCategory: filePreviewKind(upload),
            url: Option.match(partStartMs(part), {
              onNone: () =>
                `${conversationUrl}${formatAssetPermalinkHash({
                  ...reply,
                  fileUploadId: upload.id,
                  page: partPage(part),
                })}`,
              onSome: (timeMs) =>
                `${conversationUrl}${videoMomentSearch({ fileUploadId: upload.id, timeMs })}${
                  reply ? formatReplyPermalinkHash(reply) : ""
                }`,
            }),
          }),
        );
      }),
    );
  });
