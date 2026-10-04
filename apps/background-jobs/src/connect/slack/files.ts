import type { TeamConnectionPeer, UploadLocation } from "@reintersect/database/generatedClient";
import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackFileInfo } from "@reintersect/effect/services";
import type { SlackOrigin, StagedAttachment } from "#connect/slack/types";
import { Readable } from "node:stream";
import { FileSystem } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { S3Service, Slack } from "@reintersect/effect/services";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Stream, String } from "effect";
import { retryable } from "#connect/apply";
import { targetFileOwner } from "#connect/fileOwner";
import { SLACK_CONNECT_FILE_MAX_BYTES, SLACK_CONNECT_FILE_TIMEOUT } from "#connect/slack/types";
import { ConnectApplyRateLimitedError, ConnectApplyRetryableError } from "#connect/types";
import { slackFileNode } from "#slackImport/promotionContent";

const SKIPPED_FILE_MODES: ReadonlyArray<string> = ["tombstone", "hidden_by_limit"];

const rateLimited = ({ retryAfterMs }: { readonly retryAfterMs: number }) =>
  new ConnectApplyRateLimitedError({ retryAfterMs });

const dropOnPlatformCause = (fileId: string) => (error: SlackApiError) =>
  Effect.if(error.cause._tag === "SlackPlatformCause", {
    onTrue: () =>
      Effect.logWarning("Skipping a Slack file", { fileId, operation: error.operation }).pipe(
        Effect.as(Option.none<SlackFileInfo>()),
      ),
    onFalse: () => Effect.fail(new ConnectApplyRetryableError({ code: "file_unavailable" })),
  });

const isCopyable = ({ isExternal, mode }: SlackFileInfo) =>
  !(isExternal || Option.exists(mode, (value) => Array.contains(SKIPPED_FILE_MODES, value)));

const unavailableFile = ({ name, urlPrivateDownload }: SlackFileInfo): StagedAttachment => {
  const label = String.isNonEmpty(name) ? name : "Slack file";

  return {
    node: paragraphNode([
      textNode("File unavailable: "),
      Option.match(urlPrivateDownload, {
        onNone: () => textNode(label),
        onSome: (href) => textNode(label, [{ type: "link", attrs: { href } }]),
      }),
    ]),
    fileUploadId: Option.none(),
  };
};

interface StageFileOptions {
  readonly slack: SlackOrigin;
  readonly fileId: string;
  readonly orgId: string;
  readonly memberId: string;
}

const stageFile = Effect.fn("connect.slack.stageFile")(function* ({
  slack,
  fileId,
  orgId,
  memberId,
}: StageFileOptions) {
  const db = yield* PrismaService;
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;
  const client = yield* Slack;

  const found = yield* client.fileInfo({ token: slack.token, fileId }).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SlackApiError: dropOnPlatformCause(fileId),
      SlackRateLimitedError: rateLimited,
      SlackTokenInvalidError: retryable("slack_token_invalid"),
    }),
  );
  const info = Option.filter(found, isCopyable);
  const url = Option.flatMap(info, ({ urlPrivateDownload }) => urlPrivateDownload);

  if (Option.isNone(info) || Option.isNone(url)) return Option.none<StagedAttachment>();

  const file = info.value;

  if (file.size > SLACK_CONNECT_FILE_MAX_BYTES) return Option.some(unavailableFile(file));

  const fileUploadId = createId();
  const objectUrl = `${orgId}/files/${fileUploadId}`;
  const copied = yield* Effect.scoped(
    Effect.gen(function* () {
      const download = yield* client.downloadPrivateFile({
        token: slack.token,
        url: url.value,
        maxBytes: SLACK_CONNECT_FILE_MAX_BYTES,
      });
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "connect-slack-file-" });
      const path = `${directory}/file`;

      yield* download.body.pipe(Stream.run(fs.sink(path)));

      const { size } = yield* fs.stat(path);

      yield* s3.uploadFile({
        bucket: "aphrodite",
        key: objectUrl,
        file: Readable.from(Stream.toAsyncIterable(fs.stream(path))),
        contentLength: Number(size),
        contentType: file.mimetype,
      });

      return Number(size);
    }),
  ).pipe(
    Effect.timeoutTo({
      duration: SLACK_CONNECT_FILE_TIMEOUT,
      onSuccess: Option.some,
      onTimeout: () => Option.none<number>(),
    }),
    Effect.catchTags({
      SlackApiError: () => Effect.succeedNone,
      SlackRateLimitedError: rateLimited,
      SlackTokenInvalidError: retryable("slack_token_invalid"),
      S3Error: retryable("file_upload_failed"),
      BadArgument: retryable("file_transfer_failed"),
      SystemError: retryable("file_transfer_failed"),
    }),
  );

  if (Option.isNone(copied)) {
    yield* Effect.logWarning("Linking an unavailable Slack file", { fileId });

    return Option.some(unavailableFile(file));
  }

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: file.name,
      mimeType: file.mimetype,
      fileSize: copied.value,
      memberId,
      bucket: "aphrodite",
      objectUrl,
      status: "Pending",
    },
  });

  return Option.some<StagedAttachment>({
    fileUploadId: Option.some(fileUploadId),
    node: slackFileNode({
      fileUploadId,
      name: file.name,
      mimetype: file.mimetype,
      sizeBytes: copied.value,
    }),
  });
});

export interface StageFilesOptions {
  readonly slack: SlackOrigin;
  readonly fileIds: ReadonlyArray<string>;
  readonly targetPeer: TeamConnectionPeer;
  readonly createdByMemberId: string | null;
}

export const stageFiles = Effect.fn("connect.slack.stageFiles")(function* ({
  slack,
  fileIds,
  targetPeer,
  createdByMemberId,
}: StageFilesOptions) {
  if (!Array.isNonEmptyReadonlyArray(fileIds)) return [];

  const owner = yield* targetFileOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) {
    yield* Effect.logWarning("No member can own Slack files", { peerId: targetPeer.id });

    return [];
  }

  const { orgId, memberId } = owner.value;
  const staged = yield* Effect.forEach(fileIds, (fileId) =>
    stageFile({ slack, fileId, orgId, memberId }),
  );

  return Array.getSomes(staged);
});

const stagedUploadIds = (staged: ReadonlyArray<StagedAttachment>) =>
  Array.getSomes(Array.map(staged, ({ fileUploadId }) => fileUploadId));

export interface AttachStagedOptions {
  readonly staged: ReadonlyArray<StagedAttachment>;
  readonly uploadLocation: UploadLocation;
  readonly locationId: string;
}

export const attachStaged = Effect.fn("connect.slack.attachStaged")(function* ({
  staged,
  uploadLocation,
  locationId,
}: AttachStagedOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { id: { in: stagedUploadIds(staged) }, status: "Pending" },
    data: { status: "Uploaded", uploadLocation, locationId },
  });
});

export const releaseStaged = Effect.fn("connect.slack.releaseStaged")(function* (
  staged: ReadonlyArray<StagedAttachment>,
) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { id: { in: stagedUploadIds(staged) }, status: "Pending" },
    data: { status: "Cancelled" },
  });
});
