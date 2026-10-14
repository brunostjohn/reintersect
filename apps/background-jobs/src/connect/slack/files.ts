import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackFileInfo } from "@reintersect/effect/services";
import type { ChatStagedAttachment } from "#connect/chat/types";
import type { SlackOrigin } from "#connect/slack/types";
import { Readable } from "node:stream";
import { FileSystem } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { S3Service, Slack } from "@reintersect/effect/services";
import { Array, Effect, Either, Match, Option, Stream, String } from "effect";
import { slackFileNode } from "#chatImport/promotionContent";
import { retryable } from "#connect/apply";
import { fileLine, stagedLine } from "#connect/chat/standInInbound";
import { targetFileOwner } from "#connect/fileOwner";
import { SLACK_CONNECT_FILE_MAX_BYTES, SLACK_CONNECT_FILE_TIMEOUT } from "#connect/slack/types";
import {
  CONNECT_FILE_STAGING_CONCURRENCY,
  ConnectApplyRateLimitedError,
  ConnectApplyRetryableError,
} from "#connect/types";

const DELETED_FILE_MODE = "tombstone";

const HIDDEN_FILE_MODE = "hidden_by_limit";

const DELETED_FILE_CODE = "file_deleted";

type FileGap = "tooLarge" | "unavailable" | "uncopyable";

type MissingFile = "deleted" | "unreadable";

const rateLimited = ({ retryAfterMs }: { readonly retryAfterMs: number }) =>
  new ConnectApplyRateLimitedError({ retryAfterMs });

const missingOnPlatformCause = (fileId: string) => (error: SlackApiError) =>
  Match.value(error.cause).pipe(
    Match.withReturnType<
      Effect.Effect<Either.Either<SlackFileInfo, MissingFile>, ConnectApplyRetryableError>
    >(),
    Match.tag("SlackPlatformCause", ({ code }) =>
      Effect.logWarning("Skipping a Slack file", {
        fileId,
        operation: error.operation,
        code,
      }).pipe(
        Effect.as(Either.left<MissingFile>(code === DELETED_FILE_CODE ? "deleted" : "unreadable")),
      ),
    ),
    Match.orElse(() => Effect.fail(new ConnectApplyRetryableError({ code: "file_unavailable" }))),
  );

const isCopyable = ({ isExternal, mode }: SlackFileInfo) =>
  !(isExternal || Option.contains(mode, HIDDEN_FILE_MODE));

const unreadableLine = (messageUrl: Option.Option<string>) =>
  stagedLine(fileLine(m.connect_slack_file_uncopyable_unnamed(), messageUrl));

interface GapLineOptions {
  readonly gap: FileGap;
  readonly name: string;
  readonly messageUrl: Option.Option<string>;
}

const gapLine = ({ gap, name, messageUrl }: GapLineOptions) => {
  if (gap === "uncopyable" && String.isEmpty(name)) return unreadableLine(messageUrl);

  const label = String.isNonEmpty(name) ? name : m.connect_slack_file_unnamed();
  const text = Match.value(gap).pipe(
    Match.when("tooLarge", () => m.connect_slack_file_too_large({ name: label })),
    Match.when("unavailable", () => m.connect_slack_file_unavailable({ name: label })),
    Match.when("uncopyable", () => m.connect_slack_file_uncopyable({ name: label })),
    Match.exhaustive,
  );

  return stagedLine(fileLine(text, messageUrl));
};

interface StageFileOptions {
  readonly slack: SlackOrigin;
  readonly fileId: string;
  readonly messageUrl: Option.Option<string>;
  readonly orgId: string;
  readonly memberId: string;
}

const stageFile = Effect.fn("connect.slack.stageFile")(function* ({
  slack,
  fileId,
  messageUrl,
  orgId,
  memberId,
}: StageFileOptions) {
  const db = yield* PrismaService;
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;
  const client = yield* Slack;

  const found = yield* client.fileInfo({ token: slack.token, fileId }).pipe(
    Effect.map((info): Either.Either<SlackFileInfo, MissingFile> => Either.right(info)),
    Effect.catchTags({
      SlackApiError: missingOnPlatformCause(fileId),
      SlackRateLimitedError: rateLimited,
      SlackTokenInvalidError: retryable("slack_token_invalid"),
    }),
  );

  if (Either.isLeft(found)) {
    return Option.map(
      Option.liftPredicate(found.left, (missing) => missing === "unreadable"),
      () => unreadableLine(messageUrl),
    );
  }

  const file = found.right;

  if (Option.contains(file.mode, DELETED_FILE_MODE)) return Option.none<ChatStagedAttachment>();

  const url = Option.filter(file.urlPrivateDownload, () => isCopyable(file));

  if (Option.isNone(url)) {
    yield* Effect.logWarning("Linking a Slack file that cannot be copied", { fileId });

    return Option.some(gapLine({ gap: "uncopyable", name: file.name, messageUrl }));
  }

  if (file.size > SLACK_CONNECT_FILE_MAX_BYTES) {
    return Option.some(gapLine({ gap: "tooLarge", name: file.name, messageUrl }));
  }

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

    return Option.some(gapLine({ gap: "unavailable", name: file.name, messageUrl }));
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

  return Option.some<ChatStagedAttachment>({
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
  readonly messageUrl: Option.Option<string>;
  readonly targetPeer: TeamConnectionPeer;
  readonly createdByMemberId: string | null;
}

export const stageFiles = Effect.fn("connect.slack.stageFiles")(function* ({
  slack,
  fileIds,
  messageUrl,
  targetPeer,
  createdByMemberId,
}: StageFilesOptions) {
  if (!Array.isNonEmptyReadonlyArray(fileIds)) return [];

  const owner = yield* targetFileOwner(targetPeer, createdByMemberId);

  if (Option.isNone(owner)) {
    yield* Effect.logWarning("No member can own Slack files", { peerId: targetPeer.id });

    return [
      stagedLine(fileLine(m.connect_slack_files_uncopied({ count: fileIds.length }), messageUrl)),
    ];
  }

  const { orgId, memberId } = owner.value;
  const staged = yield* Effect.forEach(
    fileIds,
    (fileId) => stageFile({ slack, fileId, messageUrl, orgId, memberId }),
    { concurrency: CONNECT_FILE_STAGING_CONCURRENCY },
  );

  return Array.getSomes(staged);
});
