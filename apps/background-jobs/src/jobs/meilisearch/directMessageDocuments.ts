import type { Prisma } from "@reintersect/database";
import type { DirectMessagesIndexDocument } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, Option } from "effect";
import { MESSAGE_ATTACHMENTS_SELECT } from "#ai/messageAttachments";
import { VOICE_MEMO_TEXT_SELECT, voiceMemoStructuringMap } from "#ai/voiceMemoTexts";
import { userDisplayName } from "#circleChat/load/messages";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { messageAssetText, userMessageText } from "./agentMessageText";
import { assetTextField } from "./assetText";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const MS_PER_SECOND = 1000;

export const DIRECT_MESSAGE_SEARCH_SELECT = {
  id: true,
  kind: true,
  content: true,
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  createdAt: true,
  editedAt: true,
  fromMemberId: true,
  toMemberId: true,
  fromMember: {
    select: {
      organizationId: true,
      user: { select: { name: true, firstName: true, lastName: true } },
    },
  },
  voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
} satisfies Prisma.MemberChatMessageSelect;

type DirectMessageSearchRow = Prisma.MemberChatMessageGetPayload<{
  select: typeof DIRECT_MESSAGE_SEARCH_SELECT;
}>;

const epochSeconds = (date: Date) => Math.floor(date.getTime() / MS_PER_SECOND);

export const buildDirectMessageDocument = Effect.fn("meilisearch.buildDirectMessageDocument")(
  function* (row: DirectMessageSearchRow) {
    if (row.kind !== "message") return Option.none<DirectMessagesIndexDocument>();

    const content = row.content as JSONContent;
    const text = yield* userMessageText(content, {
      voiceMemos: voiceMemoStructuringMap(row.voiceMemos),
    });

    return Option.liftPredicate(
      {
        id: row.id,
        orgId: row.fromMember.organizationId,
        participantMemberIds: Array.dedupe([row.fromMemberId, row.toMemberId]),
        authorMemberId: row.fromMemberId,
        recipientMemberId: row.toMemberId,
        authorName: Option.getOrElse(userDisplayName(row.fromMember.user), () => ""),
        text,
        createdAt: epochSeconds(row.createdAt),
        editedAt: Option.getOrNull(Option.map(Option.fromNullable(row.editedAt), epochSeconds)),
        ...assetTextField(messageAssetText({ content, attachments: row.attachments })),
      } satisfies DirectMessagesIndexDocument,
      () => text !== "",
    );
  },
);

export const loadDirectMessageDocument = Effect.fn("meilisearch.loadDirectMessageDocument")(
  function* (messageId: string) {
    const db = yield* PrismaService;

    const row = yield* db.memberChatMessage.findUnique({
      where: { id: messageId, ...PUBLISHED_DM },
      select: DIRECT_MESSAGE_SEARCH_SELECT,
    });

    return yield* Option.match(Option.fromNullable(row), {
      onNone: () => Effect.succeed(Option.none<DirectMessagesIndexDocument>()),
      onSome: buildDirectMessageDocument,
    });
  },
);

export const loadDirectMessageDocumentsPage = Effect.fn(
  "meilisearch.loadDirectMessageDocumentsPage",
)(function* (cursor: Option.Option<string>) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    select: DIRECT_MESSAGE_SEARCH_SELECT,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: { kind: "message", ...PUBLISHED_DM, ...getReindexWhere(cursor) },
  });
  const results = yield* Effect.forEach(rows, (row) =>
    buildDirectMessageDocument(row).pipe(
      Effect.map((document) => Either.right(document)),
      Effect.catchTag("ConvertToTextError", ({ _tag }) =>
        Effect.succeed(Either.left({ errorTag: _tag, id: row.id })),
      ),
    ),
  );

  return {
    documents: Array.getSomes(Array.getRights(results)),
    nextCursor: getNextReindexCursor(rows),
    skipped: Array.getLefts(results),
  };
});

export const loadLiveDirectMessageDocumentIds = Effect.fn(
  "meilisearch.loadLiveDirectMessageDocumentIds",
)(function* (documentIds: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    select: { id: true },
    where: { id: { in: Array.fromIterable(documentIds) }, kind: "message", ...PUBLISHED_DM },
  });

  return Array.map(rows, ({ id }) => id);
});
