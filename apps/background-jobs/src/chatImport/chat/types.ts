import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { PromotionAuthorSource } from "#chatImport/authorResolver";
import type { ImportSourceScope } from "#chatImport/chat/ids";
import type { PromotionFile } from "#chatImport/promotionContent";

export type ArchiveKind = Prisma.ChatArchiveMessageModel["kind"];

export interface ChatSliceRow {
  readonly id: string;
  readonly provider: Prisma.ChatArchiveMessageModel["provider"];
  readonly kind: ArchiveKind;
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
  readonly sourceThreadId: string | null;
  readonly replyToSourceMessageId: string | null;
  readonly content: JSONContent | null;
  readonly plainText: string;
  readonly reactions: unknown;
  readonly editedAt: Date | null;
  readonly createdAt: Date;
  readonly author: PromotionAuthorSource;
}

export interface OpenChatRow {
  readonly teamId: string;
  readonly row: ChatSliceRow;
}

export interface ChatSliceCursor {
  readonly afterCreatedAt: string;
  readonly afterId: string;
}

export interface ChatCircleTarget {
  readonly importId: string;
  readonly teamId: string;
  readonly scope: ImportSourceScope;
}

export interface PlannedComment {
  readonly id: string;
  readonly archiveId: string;
  readonly content: JSONContent;
  readonly replyToMessageId: string | null;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly editedAt: Date | null;
}

export interface PlannedEntry {
  readonly id: string;
  readonly messageId: string;
  readonly createdAt: Date;
}

export interface PlannedReaction {
  readonly id: string;
  readonly commentId: string;
  readonly emoji: string;
  readonly actorId: string;
  readonly createdAt: Date;
}

export interface PlannedUpload {
  readonly fileUploadId: string;
  readonly commentId: string;
}

export interface ChatChunkPlan {
  readonly comments: ReadonlyArray<PlannedComment>;
  readonly entries: ReadonlyArray<PlannedEntry>;
  readonly reactions: ReadonlyArray<PlannedReaction>;
  readonly uploads: ReadonlyArray<PlannedUpload>;
  readonly duplicateArchiveIds: ReadonlyArray<string>;
  readonly unreadableArchiveIds: ReadonlyArray<string>;
  readonly sourceFileIds: ReadonlyArray<string>;
  readonly uploadedFiles: ReadonlyArray<
    Pick<PromotionFile, "messageId" | "status" | "fileUploadId">
  >;
}
