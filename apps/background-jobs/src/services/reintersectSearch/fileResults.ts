import type { Prisma, PrismaService } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { HydrateSearchResultsOptions } from "#services/reintersectSearch/results";
import type { ReintersectFileSearchResult } from "#services/reintersectSearch/types";
import { agentConversationAccessibleBy } from "@reintersect/database";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe, Tuple } from "effect";
import { assetKind, assetSourceOf } from "#assets/assetDocument";
import { activeCircleWhere } from "#services/reintersectSearch/access";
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

type FilePlacement = Pick<
  ReintersectFileSearchResult,
  "circle" | "conversationId" | "conversationTitle" | "source" | "url"
>;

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
    const fileHits = Array.filter(hits, (hit) => hit._federation.indexUid === "assets");

    if (!Array.isNonEmptyReadonlyArray(fileHits))
      return HashMap.empty<string, ReintersectFileSearchResult>();

    const uploads = yield* db.fileUpload.findMany({
      where: {
        id: { in: Array.map(fileHits, ({ id }) => id) },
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
          where: { id: { in: idsFor("reply") }, post: { team: activeCircleWhere(subject) } },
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
    const hitsById = byId(fileHits);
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
                source,
                url: getConversationPermalink({
                  origin: appUrl,
                  postId: post.id,
                  teamSlug: circle.slug,
                }),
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
                source,
                url: getReplyPermalink({
                  origin: appUrl,
                  parentReplyId: reply.repliesToId,
                  postId: reply.post.id,
                  replyId: reply.id,
                  teamSlug: circle.slug,
                }),
              })),
            ),
          ),
        ),
        Match.when("agent_conversation", () =>
          Option.map(HashMap.get(agentConversationsById, id), (conversation) => ({
            conversationId: conversation.id,
            conversationTitle: conversation.title,
            source,
            url: getAgentConversationPermalink({
              conversationId: conversation.id,
              origin: appUrl,
            }),
          })),
        ),
        Match.exhaustive,
      );

    return HashMap.fromIterable(
      Array.filterMap(locatedUploads, ({ location, upload }) =>
        Option.all({ hit: HashMap.get(hitsById, upload.id), place: placement(location) }).pipe(
          Option.map(({ hit, place }) =>
            Tuple.make(upload.id, {
              ...place,
              kind: "file" as const,
              caption: hit.caption?.trim() || null,
              excerpt: excerpt(
                hit._formatted?.caption,
                hit._formatted?.ocrText,
                hit._formatted?.extractedText,
                hit.caption,
              ),
              fileName: upload.fileName,
              id: upload.id,
              mediaCategory: assetKind(upload.mimeType),
            }),
          ),
        ),
      ),
    );
  });
