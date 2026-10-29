import type { JSONContent } from "@tiptap/core";
import type { ConversationPageOptions } from "#ai/tools/conversationMessagePages";
import { type Prisma, PrismaService } from "@reintersect/database";
import { assistantTextInclude } from "@reintersect/database/agentTranscript/prisma";
import { getAgentConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { filePreviewKind } from "@reintersect/effect/types";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { agentMessagePage } from "#ai/tools/agentConversationMessages";
import { callerChatReaders, ToolAudience } from "#ai/tools/audience";
import { agentChatsEveryReaderReads } from "#ai/tools/chatReaders";
import { agentConversationAccessWhere } from "#ai/tools/conversationAccess";
import { formatDisplayName, withSafeToolFailure } from "#ai/tools/lib";
import { assistantMessageText, userMessageText } from "#jobs/meilisearch/agentMessageText";

const MEMBER_AUTHOR_SELECT = {
  select: { id: true, user: { select: { firstName: true, lastName: true, name: true } } },
} satisfies Prisma.MemberDefaultArgs;

export const agentWindow = Effect.fn("ai.ReadConversation.agentWindow")(function* ({
  conversationId,
  ...options
}: ConversationPageOptions) {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;
  const audience = yield* ToolAudience;

  if (audience._tag === "Pair") return Option.none();

  const readers = yield* callerChatReaders;
  const reachable = yield* withSafeToolFailure(
    db.memberAgentConversation.findFirst({
      where: {
        id: conversationId,
        ...agentConversationAccessWhere(user),
        ...(audience._tag === "Circle"
          ? { sharedWithCircles: { some: { teamId: { in: [...audience.allowedCircleIds] } } } }
          : {}),
      },
      select: {
        id: true,
        title: true,
        createdAt: true,
        _count: { select: { assistantMessages: true, userMessages: true } },
      },
    }),
  ).pipe(Effect.map(Option.fromNullable));
  const found = yield* Option.match(readers, {
    onNone: () => Effect.succeed(reachable),
    onSome: (chat) =>
      Effect.transposeMapOption(reachable, ({ id }) =>
        withSafeToolFailure(agentChatsEveryReaderReads({ chat, conversationIds: [id] })),
      ).pipe(
        Effect.map((covered) =>
          Option.filter(reachable, ({ id }) =>
            Option.exists(covered, (ids) => HashSet.has(ids, id)),
          ),
        ),
      ),
  });

  if (Option.isNone(found)) return Option.none();

  const conversation = found.value;
  const page = yield* agentMessagePage({ conversationId, ...options });
  const attachments = {
    where: {
      fileUpload: {
        status: "Uploaded",
        agentConversationId: conversationId,
        member: { organizationId: user.orgId },
      },
    },
    orderBy: { position: "asc" },
    select: {
      fileUpload: { select: { id: true, fileName: true, mimeType: true, fileSize: true } },
    },
  } satisfies Prisma.MemberAgentConversationAttachmentFindManyArgs;

  const [userRows, assistantRows] = yield* withSafeToolFailure(
    Effect.all(
      [
        db.memberAgentConversationUserMessage.findMany({
          where: { conversationId, id: { in: page.ids } },
          select: {
            author: MEMBER_AUTHOR_SELECT,
            content: true,
            createdAt: true,
            id: true,
            attachments,
          },
        }),
        db.memberAgentConversationAssistantMessage.findMany({
          where: { conversationId, id: { in: page.ids } },
          select: { createdAt: true, id: true, ...assistantTextInclude, attachments },
        }),
      ],
      { concurrency: 2 },
    ),
  );
  const fromPerson = yield* withSafeToolFailure(
    Effect.forEach(userRows, (row) =>
      Effect.map(userMessageText(row.content as JSONContent), (text) => ({
        id: row.id,
        role: "person" as const,
        authorName: formatDisplayName(row.author.user),
        createdAt: row.createdAt,
        content: text,
        authorMemberId: row.author.id,
        attachments: row.attachments.map(({ fileUpload }) => ({
          assetId: fileUpload.id,
          fileName: fileUpload.fileName,
          mediaCategory: filePreviewKind(fileUpload),
          fileSize: fileUpload.fileSize,
        })),
        parentReplyId: null,
      })),
    ),
  );
  const fromAgent = Array.map(assistantRows, (row) => ({
    id: row.id,
    role: "agent" as const,
    authorName: null,
    createdAt: row.createdAt,
    content: assistantMessageText(row),
    authorMemberId: null,
    attachments: row.attachments.map(({ fileUpload }) => ({
      assetId: fileUpload.id,
      fileName: fileUpload.fileName,
      mediaCategory: filePreviewKind(fileUpload),
      fileSize: fileUpload.fileSize,
    })),
    parentReplyId: null,
  }));
  const rendered = HashMap.fromIterable(
    Array.map([...fromPerson, ...fromAgent], (message) => [message.id, message] as const),
  );

  return Option.some({
    id: conversation.id,
    kind: "agent" as const,
    title: conversation.title ?? "",
    url: getAgentConversationPermalink({ origin: appUrl, conversationId: conversation.id }),
    createdAt: conversation.createdAt,
    content: "",
    authorName: null,
    authorMemberId: null,
    circle: null,
    fromChat: false,
    card: null,
    decision: null,
    attachments: [],
    messageCount: conversation._count.userMessages + conversation._count.assistantMessages,
    messages: Array.filterMap(page.ids, (id) => HashMap.get(rendered, id)),
    previous: page.previous,
    next: page.next,
  });
});
