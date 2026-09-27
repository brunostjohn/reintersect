import { RateLimiter } from "@effect/experimental";
import { type FileUpload, PrismaService } from "@reintersect/database";
import { GenericError, NotFoundError, RateLimitError } from "@reintersect/effect/errors";
import { assertFileLocationAccess, Mux, S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Option, pipe } from "effect";
import { assertCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";
import { DbError } from "#errors/index";
import { FILE_BANDWIDTH_LIMIT, fileBandwidthKey } from "#utils/fileBandwidth";
import { type DownloadVariant, jpegDownloadRung } from "#utils/imageDownload";

export { FILE_BANDWIDTH_LIMIT as FILE_DOWNLOAD_RATE_LIMIT } from "#utils/fileBandwidth";

interface PrepareFileDownloadOptions {
  fileId: string;
  memberId: string;
}

interface PrepareSharedFileDownloadOptions {
  fileId: string;
  userId: string;
}

const MUX_BUCKET = "mux";

const MP4_MIME_TYPE = "video/mp4";

const EXTENSION_PATTERN = /(?<=.)\.[^.]*$/u;

const isMuxHosted = (file: Pick<FileUpload, "bucket">) => file.bucket === MUX_BUCKET;

export const downloadIdentity = (file: Pick<FileUpload, "bucket" | "fileName" | "mimeType">) =>
  isMuxHosted(file)
    ? { fileName: `${file.fileName.replace(EXTENSION_PATTERN, "")}.mp4`, mimeType: MP4_MIME_TYPE }
    : { fileName: file.fileName, mimeType: file.mimeType };

const loadDownloadableFile = Effect.fn("files.loadDownloadableFile")(function* (fileId: string) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileId, status: "Uploaded" },
      include: {
        member: { select: { organizationId: true } },
        videoAsset: { select: { status: true, playbackId: true, staticRenditionStatus: true } },
      },
    })
    .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

  if (!file) {
    return yield* new NotFoundError({ message: "File not found" });
  }

  yield* Effect.annotateCurrentSpan({
    fileId: file.id,
    fileName: file.fileName,
    fileSize: file.fileSize,
    mimeType: file.mimeType,
  });

  return file;
});

type DownloadableFile = Effect.Effect.Success<ReturnType<typeof loadDownloadableFile>>;

interface ApplyFileDownloadPolicyOptions {
  file: DownloadableFile;
  memberId: string;
  requireLocationAccess: boolean;
}

const applyFileDownloadPolicy = Effect.fn("files.applyFileDownloadPolicy")(function* ({
  file,
  memberId,
  requireLocationAccess,
}: ApplyFileDownloadPolicyOptions) {
  const ratelimiter = yield* RateLimiter.RateLimiter;

  yield* Effect.if(requireLocationAccess, {
    onTrue: () => assertFileLocationAccess({ file, policy: { kind: "member", memberId } }),
    onFalse: () => assertFileLocationAccess({ file, policy: { kind: "live" } }),
  });

  yield* ratelimiter
    .consume({
      key: fileBandwidthKey("download", memberId),
      limit: FILE_BANDWIDTH_LIMIT,
      window: Duration.hours(1),
      tokens: file.fileSize,
      onExceeded: "fail",
      algorithm: "token-bucket",
    })
    .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

  return file;
});

export const prepareFileDownload = Effect.fn("files.prepareFileDownload")(function* ({
  fileId,
  memberId,
}: PrepareFileDownloadOptions) {
  const file = yield* loadDownloadableFile(fileId);
  return yield* applyFileDownloadPolicy({ file, memberId, requireLocationAccess: true });
});

export const prepareSharedFileDownload = Effect.fn("files.prepareSharedFileDownload")(function* ({
  fileId,
  userId,
}: PrepareSharedFileDownloadOptions) {
  const db = yield* PrismaService;
  const file = yield* loadDownloadableFile(fileId);
  const { organizationId } = file.member;

  yield* assertCurrentBillableSubscriptionRow(organizationId);

  const requesterMember = yield* db.member
    .findFirst({
      where: { organizationId, userId, deactivated: false },
    })
    .pipe(
      Effect.mapError((error) => new DbError({ message: error.message })),
      Effect.andThen(Option.fromNullable),
    );

  return yield* applyFileDownloadPolicy({
    file,
    memberId: requesterMember.id,
    requireLocationAccess: false,
  });
});

const issueRenditionDownloadUrl = Effect.fn("files.issueRenditionDownloadUrl")(function* (
  file: DownloadableFile,
) {
  const mux = yield* Mux;

  const playbackId = yield* pipe(
    Option.fromNullable(file.videoAsset),
    Option.filter((asset) => asset.status === "Ready" && asset.staticRenditionStatus === "Ready"),
    Option.flatMap((asset) => Option.fromNullable(asset.playbackId)),
    Effect.orElseFail(() => new NotFoundError({ message: "The video is still processing" })),
  );

  const url = yield* mux.signedStaticRenditionUrl({ playbackId }).pipe(
    Effect.tapErrorTag("MuxError", (error) =>
      Effect.logWarning("The video download could not be signed", {
        operation: error.operation,
        reason: error.reason,
      }),
    ),
    Effect.catchTag("MuxError", () =>
      Effect.fail(new GenericError({ message: "The video download could not be prepared" })),
    ),
  );

  return { url, ...downloadIdentity(file), format: "original" as const };
});

interface IssueStoredDownloadUrlOptions {
  readonly file: DownloadableFile;
  readonly variant: DownloadVariant | undefined;
  readonly expireIn: number | undefined;
}

const issueStoredDownloadUrl = Effect.fn("files.issueStoredDownloadUrl")(function* ({
  file,
  variant,
  expireIn,
}: IssueStoredDownloadUrlOptions) {
  const { getFile } = yield* S3Service;

  const target = Option.match(
    jpegDownloadRung({ file, orgId: file.member.organizationId, variant }),
    {
      onNone: () => ({
        key: file.objectUrl,
        cdn: file.bucket,
        fileName: file.fileName,
        mimeType: file.mimeType,
        format: "original" as const,
      }),
      onSome: (rung) => ({ ...rung, cdn: "aphrodite", format: "jpeg" as const }),
    },
  );

  const url = yield* getFile({
    key: target.key,
    cdn: target.cdn,
    fileName: target.fileName,
    ...(expireIn !== undefined && { expireIn }),
  });

  return { url, fileName: target.fileName, mimeType: target.mimeType, format: target.format };
});

interface IssueFileDownloadUrlOptions {
  readonly file: DownloadableFile;
  readonly variant?: DownloadVariant;
  readonly expireIn?: number;
}

export const issueFileDownloadUrl = Effect.fn("files.issueFileDownloadUrl")(function* ({
  file,
  variant,
  expireIn,
}: IssueFileDownloadUrlOptions) {
  return yield* Effect.if(isMuxHosted(file), {
    onTrue: () => issueRenditionDownloadUrl(file),
    onFalse: () => issueStoredDownloadUrl({ file, variant, expireIn }),
  });
});
