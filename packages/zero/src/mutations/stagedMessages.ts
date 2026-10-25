import type { StagedUploads } from "@reintersect/database/browser";
import type { JSONContent } from "@tiptap/core";
import { StagedUploadsSchema } from "@reintersect/database/browser";
import { getContentStatus, getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, Option, Schema } from "effect";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";

export const STAGED_MESSAGE_REFUSAL = "That message is still uploading";

export const QUEUED_BEHIND_REFUSAL =
  "A queued message waits behind one of your own messages still uploading in the same place";

interface BareStagedSendOptions {
  readonly staged: Option.Option<StagedUploads>;
  readonly content: JSONContent;
}

export const isBareStagedSend = ({ staged, content }: BareStagedSendOptions) =>
  Option.exists(staged, (uploads) => Array.isNonEmptyReadonlyArray(uploads)) &&
  getContentStatus(content).isEmpty;

interface StagedRow {
  readonly uploadStaged: boolean;
}

export const rejectStagedMessage = ({ uploadStaged }: StagedRow) =>
  Effect.fail(new NotAllowedException({ message: STAGED_MESSAGE_REFUSAL })).pipe(
    Effect.when(() => uploadStaged),
  );

const stagedArgument = (argumentName: string, message: string) =>
  new InvalidArgumentException({ argumentName, message });

export const requireQueueHead = (found: boolean) =>
  Effect.fail(stagedArgument("queuedBehind", QUEUED_BEHIND_REFUSAL)).pipe(
    Effect.unless(() => found),
  );

interface MarkedStagedUploadsOptions {
  readonly stored: unknown;
  readonly failedLocalIds: ReadonlyArray<string>;
}

export const markedStagedUploads = Effect.fn("stagedMessages.markedStagedUploads")(function* ({
  stored,
  failedLocalIds,
}: MarkedStagedUploadsOptions) {
  const uploads = yield* Schema.decodeUnknown(StagedUploadsSchema)(stored ?? []).pipe(Effect.orDie);
  const unchanged = Array.every(
    uploads,
    ({ localId, failed }) => (failed === true) === Array.contains(failedLocalIds, localId),
  );

  if (unchanged) return Option.none<StagedUploads>();

  return Option.some<StagedUploads>(
    Array.map(uploads, (upload) => ({
      ...upload,
      failed: Array.contains(failedLocalIds, upload.localId),
    })),
  );
});

interface StagedSendOptions {
  readonly uploadStaged: boolean | undefined;
  readonly stagedUploads: StagedUploads | undefined;
  readonly queuedBehind: string | undefined;
  readonly content: JSONContent;
}

export const stagedSend = Effect.fn("stagedMessages.stagedSend")(function* ({
  uploadStaged,
  stagedUploads,
  queuedBehind,
  content,
}: StagedSendOptions) {
  if (uploadStaged !== true) {
    if (stagedUploads !== undefined) {
      return yield* stagedArgument("stagedUploads", "Only a staged message lists its uploads");
    }

    if (queuedBehind !== undefined) {
      return yield* stagedArgument("queuedBehind", "Only a staged message queues behind another");
    }

    return Option.none<StagedUploads>();
  }

  if (
    stagedUploads === undefined ||
    (!Array.isNonEmptyReadonlyArray(stagedUploads) && queuedBehind === undefined)
  ) {
    return yield* stagedArgument(
      "stagedUploads",
      "A staged message lists the uploads it waits for",
    );
  }

  if (Array.isNonEmptyReadonlyArray(getUploadAssetIds(content))) {
    return yield* stagedArgument(
      "content",
      "A staged message holds only its text until its uploads finish",
    );
  }

  return Option.some(stagedUploads);
});
