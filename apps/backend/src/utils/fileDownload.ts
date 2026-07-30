import { RateLimiter } from "@effect/experimental";
import { type FileUpload, PrismaService } from "@reintersect/database";
import { NotFoundError, RateLimitError } from "@reintersect/effect/errors";
import { Duration, Effect, Option } from "effect";
import { assertCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";
import { DbError } from "#errors/index";
import { FILE_BANDWIDTH_LIMIT, fileBandwidthKey } from "#utils/fileBandwidth";
import { hasAccessToFile } from "#utils/fileUploadAccess";

export { FILE_BANDWIDTH_LIMIT as FILE_DOWNLOAD_RATE_LIMIT } from "#utils/fileBandwidth";

interface PrepareFileDownloadOptions {
  fileId: string;
  memberId: string;
}

interface PrepareSharedFileDownloadOptions {
  fileId: string;
  userId: string;
}

interface DownloadableFile extends FileUpload {
  member: {
    organizationId: string;
  };
}

const loadDownloadableFile = Effect.fn("files.loadDownloadableFile")(function* (fileId: string) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileId, status: "Uploaded" },
      include: { member: { select: { organizationId: true } } },
    })
    .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

  if (!file) {
    return yield* Effect.fail(new NotFoundError({ message: "File not found" }));
  }

  yield* Effect.annotateCurrentSpan({
    fileId: file.id,
    fileName: file.fileName,
    fileSize: file.fileSize,
    mimeType: file.mimeType,
  });

  return file;
});

interface ApplyFileDownloadPolicyOptions {
  file: DownloadableFile;
  memberId: string;
  requireLocationAccess: boolean;
}

/**
 * Direct downloads and link creation retain the file's location-level access policy. Explicitly
 * shared links only require active workspace membership, which is established by the caller.
 * Authorization runs before bandwidth is charged so denied requests cannot consume another
 * member's quota.
 */
const applyFileDownloadPolicy = Effect.fn("files.applyFileDownloadPolicy")(function* ({
  file,
  memberId,
  requireLocationAccess,
}: ApplyFileDownloadPolicyOptions) {
  const ratelimiter = yield* RateLimiter.RateLimiter;

  if (requireLocationAccess) {
    yield* hasAccessToFile({ fileId: file.id, memberId });
  }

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

  const authorizedFile: FileUpload = yield* applyFileDownloadPolicy({
    file,
    memberId: requesterMember.id,
    requireLocationAccess: false,
  });
  return authorizedFile;
});
