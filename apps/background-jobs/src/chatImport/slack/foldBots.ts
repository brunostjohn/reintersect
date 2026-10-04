import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DayFile } from "@reintersect/slack-export";
import type { DayFileImportContext } from "#chatImport/slack/dayFileImport";
import { selectBotTimeline } from "@reintersect/chat-import/fold";
import {
  classifyMessage,
  decodeDayFile,
  isBotMessage,
  toFoldBotMessage,
} from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option } from "effect";
import { SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#chatImport/constants";
import { importDayFile } from "#chatImport/slack/dayFileImport";

const readBotMessages = (archive: ZipArchive, dayFile: DayFile) =>
  archive.readEntry(dayFile.entryName, { maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES }).pipe(
    Effect.flatMap((bytes) => decodeDayFile({ entryName: dayFile.entryName, bytes })),
    Effect.map(({ messages }) =>
      Array.filter(
        messages,
        (message) =>
          isBotMessage(message) && Option.isSome(classifyMessage(message, { keepBots: true })),
      ),
    ),
    Effect.catchTags({
      ZipEntryReadError: () => Effect.succeed([]),
      ZipEntryTooLargeError: () => Effect.succeed([]),
      ExportDecodeError: () => Effect.succeed([]),
    }),
  );

interface DroppedBotMessagesOptions {
  readonly archive: ZipArchive;
  readonly dayFiles: ReadonlyArray<DayFile>;
}

const droppedBotMessages = Effect.fn("chatImport.droppedBotMessages")(function* ({
  archive,
  dayFiles,
}: DroppedBotMessagesOptions) {
  const bots = yield* Effect.forEach(dayFiles, (dayFile) => readBotMessages(archive, dayFile)).pipe(
    Effect.map((perFile) => Array.map(Array.flatten(perFile), toFoldBotMessage)),
  );
  const kept = HashSet.fromIterable(
    Array.map(selectBotTimeline(bots), ({ sourceMessageId }) => sourceMessageId),
  );
  const dropped = HashSet.difference(
    HashSet.fromIterable(Array.map(bots, ({ sourceMessageId }) => sourceMessageId)),
    kept,
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.fold.bot_messages": bots.length,
    "slack_import.fold.bot_messages_kept": HashSet.size(kept),
  });

  return dropped;
});

interface ImportFoldedHistoryOptions {
  readonly context: DayFileImportContext;
  readonly dayFiles: ReadonlyArray<DayFile>;
}

export const importFoldedHistory = Effect.fn("chatImport.importFoldedHistory")(function* ({
  context,
  dayFiles,
}: ImportFoldedHistoryOptions) {
  const dropMessageIds = yield* droppedBotMessages({ archive: context.archive, dayFiles });

  yield* Effect.forEach(
    dayFiles,
    (dayFile) => importDayFile(context, { dayFile, dropMessageIds }),
    { discard: true },
  );
});
