import type { FileUpload, PrismaService } from "@reintersect/database";
import type { GenericError } from "@reintersect/effect/errors";
import type { MuxError, S3Service } from "@reintersect/effect/services";
import type { Effect } from "effect";

export interface VideoCleanupResources {
  readonly muxAssetId: string | null;
  readonly muxUploadId: string | null;
}

export interface VideoCleanupTarget {
  readonly videoAsset: VideoCleanupResources | null;
}

export type FileUploadRecord = Pick<
  FileUpload,
  "bucket" | "fileName" | "id" | "mimeType" | "objectUrl"
> &
  VideoCleanupTarget & {
    readonly member: { readonly organizationId: string };
  };

export type FileCleanupRecord = FileUploadRecord &
  Pick<
    FileUpload,
    "agentAttachmentSource" | "locationId" | "status" | "updatedAt" | "uploadLocation"
  > & {
    readonly agentConversationAttachment: { readonly id: string } | null;
  };

export interface DeleteAssetVariantsOptions {
  readonly fileUploadId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly orgId: string;
}

export interface FileObjectDeleters {
  readonly agentAttachmentsBucket: string;
  readonly deleteAgentAttachment: S3Service["deleteAgentAttachment"];
  readonly deleteFile: S3Service["deleteFile"];
  readonly deleteVideoResources: DeleteVideoResources;
}

export type DeleteVideoResources = (
  file: VideoCleanupTarget,
) => Effect.Effect<void, MuxError | GenericError>;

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
  readonly deleteVideoResources: DeleteVideoResources;
  readonly file: FileUploadRecord;
}

export interface ReconcileEntityImage {
  readonly id: string;
  readonly image: string | null;
}

export interface ScheduleEntityTransformsOptions {
  readonly entities: ReadonlyArray<ReconcileEntityImage>;
  readonly kind: "app" | "app-stream" | "emoji" | "member-banner" | "org" | "team" | "user";
}

export type ReconcileGroup =
  | "apps"
  | "appStreams"
  | "customEmojiCaptions"
  | "customEmojis"
  | "files"
  | "memberBanners"
  | "orgs"
  | "teams"
  | "users";

export type ReconcileCursor = Readonly<Partial<Record<ReconcileGroup, string>>>;

export type PageRenderBackfillFile = Pick<
  FileUpload,
  "fileName" | "mimeType" | "pageCount" | "renderedPageCount"
>;
