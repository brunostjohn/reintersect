import type { DayFile, ZipArchive } from "@reintersect/slack-export";
import type { DayFileImportContext } from "#slackImport/archiveWriter";
import {
  classifyMessage,
  decodeDayFile,
  isBotMessage,
  selectBotTimeline,
} from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option } from "effect";
import { importDayFile } from "#slackImport/archiveWriter";
import { SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#slackImport/constants";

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

const droppedBotMessages = Effect.fn("slackImport.droppedBotMessages")(function* ({
  archive,
  dayFiles,
}: DroppedBotMessagesOptions) {
  const bots = yield* Effect.forEach(dayFiles, (dayFile) => readBotMessages(archive, dayFile)).pipe(
    Effect.map(Array.flatten),
  );
  const kept = HashSet.fromIterable(Array.map(selectBotTimeline(bots), ({ ts }) => ts));
  const dropped = HashSet.difference(HashSet.fromIterable(Array.map(bots, ({ ts }) => ts)), kept);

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

export const importFoldedHistory = Effect.fn("slackImport.importFoldedHistory")(function* ({
  context,
  dayFiles,
}: ImportFoldedHistoryOptions) {
  const dropTs = yield* droppedBotMessages({ archive: context.archive, dayFiles });

  yield* Effect.forEach(dayFiles, (dayFile) => importDayFile(context, { dayFile, dropTs }), {
    discard: true,
  });
});
