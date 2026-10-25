import { type Prisma, PrismaService } from "@reintersect/database";
import { linkHostname } from "@reintersect/effect/links";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { boundPostResourcesWhere } from "#ai/executionResources";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { attachmentsFor, loadPostAttachments } from "#memory/sourceAttachments";

export const MATERIALIZED_REFERENCES_MAX = 40;

const MATERIALIZED_FILE_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  bucket: true,
  objectUrl: true,
  pageCount: true,
  renderedPageCount: true,
  derivative: { select: { summaryShort: true, partCount: true, thumbnailKey: true } },
  videoAsset: { select: { durationMs: true, status: true, transcriptStatus: true } },
} satisfies Prisma.FileUploadSelect;

export type MaterializedFile = Prisma.FileUploadGetPayload<{
  select: typeof MATERIALIZED_FILE_SELECT;
}>;

export interface ListMaterializedFilesOptions {
  readonly conversationId: string;
  readonly organizationId: string;
}

const listConversationFiles = Effect.fn("codingWorkspaceMaterialize.listConversationFiles")(
  function* (conversationId: string) {
    const db = yield* PrismaService;

    const rows = yield* db.memberAgentConversationAttachment.findMany({
      where: {
        fileUpload: { status: "Uploaded" },
        OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
      },
      select: {
        position: true,
        userMessage: { select: { createdAt: true } },
        assistantMessage: { select: { createdAt: true } },
        fileUpload: { select: MATERIALIZED_FILE_SELECT },
      },
    });
    const messageTime = (row: (typeof rows)[number]) =>
      (row.userMessage ?? row.assistantMessage)?.createdAt.getTime() ?? 0;

    return pipe(
      rows,
      Array.sort(
        Order.combine(
          Order.mapInput(Order.number, messageTime),
          Order.mapInput(Order.number, (row: (typeof rows)[number]) => row.position),
        ),
      ),
      Array.map(({ fileUpload }) => fileUpload),
    );
  },
);

interface ListPostFilesOptions {
  readonly postId: string;
  readonly organizationId: string;
}

const listPostFiles = Effect.fn("codingWorkspaceMaterialize.listPostFiles")(function* ({
  postId,
  organizationId,
}: ListPostFilesOptions) {
  const db = yield* PrismaService;

  const [post, replies] = yield* Effect.all([
    db.teamMessageBoardPost.findUnique({ where: { id: postId }, select: { content: true } }),
    db.teamMessageBoardPostEvent.findMany({
      where: { rootPostId: postId, kind: "reply", reply: { is: PUBLISHED_COMMENT } },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { id: true, reply: { select: { id: true, content: true } } },
    }),
  ]);

  if (post === null) return Array.empty<MaterializedFile>();

  const contents = [
    { content: post.content, key: postId, location: "Post" as const, locationId: postId },
    ...Array.filterMap(replies, (event) =>
      Option.map(Option.fromNullable(event.reply), (reply) => ({
        content: reply.content,
        key: event.id,
        location: "Comment" as const,
        locationId: reply.id,
      })),
    ),
  ];
  const loaded = yield* loadPostAttachments({ contents, organizationId });
  const ids = pipe(
    contents,
    Array.flatMap(({ key }) => attachmentsFor(loaded, key)),
    Array.map(({ id }) => id),
    Array.dedupe,
  );

  if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<MaterializedFile>();

  const rows = yield* db.fileUpload.findMany({
    where: { id: { in: [...ids] }, status: "Uploaded" },
    select: MATERIALIZED_FILE_SELECT,
  });
  const byId = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));

  return Array.filterMap(ids, (id) => HashMap.get(byId, id));
});

export const listMaterializedFiles = Effect.fn("codingWorkspaceMaterialize.listFiles")(function* ({
  conversationId,
  organizationId,
}: ListMaterializedFilesOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: { initiatedFromPostId: true },
  });
  const postFiles = yield* Option.match(Option.fromNullable(conversation?.initiatedFromPostId), {
    onNone: () => Effect.succeed(Array.empty<MaterializedFile>()),
    onSome: (postId) => listPostFiles({ postId, organizationId }),
  });
  const conversationFiles = yield* listConversationFiles(conversationId);

  return Array.dedupeWith(
    [...postFiles, ...conversationFiles],
    (left, right) => left.id === right.id,
  );
});

const REFERENCE_RESOURCE_SELECT = {
  goneAt: true,
  webPage: {
    select: {
      id: true,
      normalizedUrl: true,
      title: true,
      seedTitle: true,
      status: true,
      content: { select: { version: true, partCount: true, summaryShort: true } },
    },
  },
} satisfies Prisma.ConnectorResourceSelect;

type ReferenceResource = Prisma.ConnectorResourceGetPayload<{
  select: typeof REFERENCE_RESOURCE_SELECT;
}>;

export interface MaterializedReference {
  readonly webPageId: string;
  readonly url: string;
  readonly title: string;
  readonly version: number;
  readonly summaryShort: string;
}

const readableReference = (resource: ReferenceResource) =>
  pipe(
    Option.fromNullable(resource.webPage),
    Option.filter((page) => resource.goneAt === null && page.status === "Ready"),
    Option.flatMap((page) =>
      Option.map(Option.fromNullable(page.content), (content) => ({ content, page })),
    ),
    Option.filter(({ content }) => content.partCount > 0),
    Option.map(
      ({ content, page }): MaterializedReference => ({
        webPageId: page.id,
        url: page.normalizedUrl,
        title:
          page.title || page.seedTitle || linkHostname(page.normalizedUrl) || page.normalizedUrl,
        version: content.version,
        summaryShort: content.summaryShort,
      }),
    ),
  );

export const listMaterializedReferences = Effect.fn("codingWorkspaceMaterialize.listReferences")(
  function* ({ conversationId, organizationId }: ListMaterializedFilesOptions) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation.findUnique({
      where: { id: conversationId },
      select: { initiatedFromPostId: true, memberId: true, member: { select: { userId: true } } },
    });
    const origin = Option.all({
      memberId: Option.fromNullable(conversation?.memberId),
      postId: Option.fromNullable(conversation?.initiatedFromPostId),
      userId: Option.fromNullable(conversation?.member?.userId),
    });
    const postResources = yield* Option.match(origin, {
      onNone: () => Effect.succeed([]),
      onSome: ({ memberId, postId, userId }) =>
        db.postResource.findMany({
          where: {
            ...boundPostResourcesWhere(postId, { memberId, orgId: organizationId, userId }),
            provider: "Web",
          },
          orderBy: { createdAt: "asc" },
          select: { resource: { select: REFERENCE_RESOURCE_SELECT } },
        }),
    });
    const occurrences = yield* db.referenceOccurrence.findMany({
      where: { organizationId, agentConversationId: conversationId, provider: "Web" },
      orderBy: [{ createdAt: "asc" }, { position: "asc" }],
      select: { resource: { select: REFERENCE_RESOURCE_SELECT } },
    });

    return pipe(
      [...postResources, ...occurrences],
      Array.filterMap(({ resource }) => readableReference(resource)),
      Array.dedupeWith((left, right) => left.webPageId === right.webPageId),
      Array.take(MATERIALIZED_REFERENCES_MAX),
    );
  },
);
