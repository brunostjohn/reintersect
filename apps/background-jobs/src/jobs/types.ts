import type { Prisma, PrismaService } from "@reintersect/database";
import type { GenericError } from "@reintersect/effect/errors";
import type { S3Service } from "@reintersect/effect/services";
import type { Effect } from "effect";

export type FileUploadRecord = Prisma.FileUploadGetPayload<Record<string, never>>;

export type FileCleanupRecord = Prisma.FileUploadGetPayload<{
  include: { agentConversationAttachment: { select: { id: true } } };
}>;

export interface FileObjectDeleters {
  readonly agentAttachmentsBucket: string;
  readonly deleteAgentAttachment: S3Service["deleteAgentAttachment"];
  readonly deleteFile: S3Service["deleteFile"];
}

export interface PrunePendingFileOptions extends FileObjectDeleters {
  readonly cutoff: Date;
  readonly database: PendingFileCleanupDatabase;
  readonly file: FileCleanupRecord;
}

export interface ClaimPendingFileOptions {
  readonly cutoff: Date;
  readonly file: FileCleanupRecord;
}

export interface PendingFileCleanupDatabase {
  readonly claimFile: (options: ClaimPendingFileOptions) => Effect.Effect<boolean, GenericError>;
  readonly completeFile: (fileId: string) => Effect.Effect<void, GenericError>;
  readonly loadFiles: (
    cutoff: Date,
  ) => Effect.Effect<ReadonlyArray<FileCleanupRecord>, GenericError>;
}

export interface RunPendingFileCleanupBatchOptions extends FileObjectDeleters {
  readonly cutoff: Date;
  readonly database: PendingFileCleanupDatabase;
}

export interface DeleteMarkedFileOptions {
  readonly db: PrismaService;
  readonly deleteFile: S3Service["deleteFile"];
  readonly file: FileUploadRecord;
}
