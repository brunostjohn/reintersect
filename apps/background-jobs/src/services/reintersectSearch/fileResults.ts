import type { Prisma, PrismaService } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { HydrateSearchResultsOptions } from "#services/reintersectSearch/results";
import type { ReintersectFileSearchResult } from "#services/reintersectSearch/types";
import { agentConversationAccessibleBy } from "@reintersect/database";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { filePreviewKind } from "@reintersect/effect/types";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe, Struct, Tuple } from "effect";
import { Audience, callerChatReaders, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { assetSourceOf } from "#assets/assetDocument";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { bestPartsByFile, fileIdsOfHits } from "#services/reintersectSearch/fileHits";
import {
  type FilePlacement,
  fileUrl,
  replyPlacement,
} from "#services/reintersectSearch/filePlacement";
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

const fileLocation = (upload: FileUploadRow) => {
  const source = assetSourceOf(upload);
  const message =
    upload.agentConversationAttachment?.userMessage ??
    upload.agentConversationAttachment?.assistantMessage;
  const id = source === "agent_conversation" ? message?.conversationId : upload.locationId;

  return source === undefined || id == null ? Option.none() : Option.some({ id, source });
};

type FileLocation = Option.Option.Value<ReturnType<typeof fileLocation>>;

const plainTitle = <
  Row extends { readonly title: unknown; readonly aiGeneratedTitle: string | null },
>(
  row: Row,
) =>
  conversationTitlePlainText({
    title: row.title as JSONContent,
    aiGeneratedTitle: row.aiGeneratedTitle,
  }).pipe(Effect.map((conversationTitle) => ({ ...row, conversationTitle })));

export const makeFileResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateFiles")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSearchResultsOptions) {
    const audience = yield* ToolAudience;
    const readers = yield* callerChatReaders;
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
          select: { id: true, teamId: true, title: true, aiGeneratedTitle: true },
        })
        .pipe(Effect.flatMap((rows) => Effect.forEach(rows, plainTitle))),
      db.teamMessageBoardPostComment
        .findMany({
          where: {
            ...PUBLISHED_COMMENT,
            id: { in: idsFor("reply") },
            AND: [
              {
                OR: [
                  { post: { team: activeCircleWhere(subject) } },
                  { postId: null, team: activeCircleWhere(subject) },
                ],
              },
            ],
            ...(sharedOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
          },
          select: {
            id: true,
            postId: true,
            repliesToId: true,
            teamId: true,
            streamEntry: { select: { id: true } },
            post: { select: { id: true, teamId: true, title: true, aiGeneratedTitle: true } },
          },
        })
        .pipe(
          Effect.flatMap((rows) =>
            Effect.forEach(rows, (reply) =>
              Effect.map(
                Effect.transposeMapOption(Option.fromNullable(reply.post), plainTitle),
                (post) => ({ ...reply, post }),
              ),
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
                baseUrl: getConversationPermalink({
                  origin: appUrl,
                  postId: post.id,
                  teamSlug: circle.slug,
                }),
                chat: false,
                source,
              })),
            ),
          ),
        ),
        Match.when("reply", () =>
          Option.flatMap(HashMap.get(repliesById, id), (reply) =>
            pipe(
              Option.fromNullable(reply.teamId),
              Option.orElse(() => Option.map(reply.post, ({ teamId }) => teamId)),
              Option.flatMap((teamId) => HashMap.get(circlesById, teamId)),
              Option.map((circle) => replyPlacement({ circle, reply })),
            ),
          ),
        ),
        Match.when("agent_conversation", () =>
          Option.map(HashMap.get(agentConversationsById, id), (conversation) => ({
            conversationId: conversation.id,
            conversationTitle: conversation.title,
            baseUrl: getAgentConversationPermalink({
              conversationId: conversation.id,
              origin: appUrl,
            }),
            chat: false,
            source,
          })),
        ),
        Match.exhaustive,
      );
    const admittedByAudience = ({ circle }: FilePlacement) =>
      Audience.$match(audience, {
        Caller: () => Option.isNone(readers) || circle !== undefined,
        Circle: ({ allowedCircleIds }) =>
          circle !== undefined && allowedCircleIds.includes(circle.id),
        Pair: ({ allowedCircleIds }) =>
          circle !== undefined && allowedCircleIds.includes(circle.id),
      });

    return HashMap.fromIterable(
      Array.filterMap(locatedUploads, ({ location, upload }) => {
        const hit = Option.getOrUndefined(HashMap.get(hitsById, upload.id));
        const part = HashMap.get(partsById, upload.id);

        const admitted = Option.filter(placement(location), admittedByAudience);

        return Option.map(admitted, (placed) =>
          Tuple.make(upload.id, {
            ...Struct.omit(placed, "baseUrl", "chat", "reply"),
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
            url: fileUrl({ fileUploadId: upload.id, part, placement: placed }),
          }),
        );
      }),
    );
  });
