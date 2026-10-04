import type { ArchiveMessageDraft, ConvertContext, ImportWindow } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DayFile, PreparedDayFile } from "@reintersect/slack-export";
import type { ArchiveTarget } from "#chatImport/archiveWriter";
import { decodeDayFile, prepareDayFile } from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option } from "effect";
import { writePreparedArchive } from "#chatImport/archiveWriter";
import { SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#chatImport/constants";

export interface DayFileImportContext {
  readonly target: ArchiveTarget;
  readonly archive: ZipArchive;
  readonly window: ImportWindow;
  readonly ctx: ConvertContext;
}

interface ImportDayFileOptions {
  readonly dayFile: DayFile;
  readonly includeOutsideWindow?: ReadonlySet<string>;
  readonly dropMessageIds?: HashSet.HashSet<string>;
}

const withoutDropped = (prepared: PreparedDayFile, dropMessageIds: HashSet.HashSet<string>) => {
  const drafts = Array.filter(
    prepared.drafts,
    ({ sourceMessageId }) => !HashSet.has(dropMessageIds, sourceMessageId),
  );
  const ids = HashSet.fromIterable(Array.map(drafts, ({ id }) => id));
  const authors = HashSet.fromIterable(
    Array.filterMap(drafts, ({ authorSourceUserId }) => Option.fromNullable(authorSourceUserId)),
  );

  return {
    drafts,
    files: Array.filter(prepared.files, ({ messageId }) => HashSet.has(ids, messageId)),
    unknownAuthors: Array.filter(prepared.unknownAuthors, ({ sourceUserId }) =>
      HashSet.has(authors, sourceUserId),
    ),
  } satisfies PreparedDayFile;
};

const skippedDayFile = (dayFile: DayFile) => (error: { readonly _tag: string }) =>
  Effect.logWarning("Skipped an unreadable Slack day file", {
    entryName: dayFile.entryName,
    cause: error._tag,
  }).pipe(Effect.as<ReadonlyArray<ArchiveMessageDraft>>([]));

export const importDayFile = Effect.fn("chatImport.importDayFile")(function* (
  { target, archive, window, ctx }: DayFileImportContext,
  { dayFile, includeOutsideWindow, dropMessageIds = HashSet.empty() }: ImportDayFileOptions,
) {
  const { importId, channel } = target;
  const skip = skippedDayFile(dayFile);

  return yield* Effect.gen(function* () {
    const bytes = yield* archive.readEntry(dayFile.entryName, {
      maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES,
    });
    const { messages } = yield* decodeDayFile({ entryName: dayFile.entryName, bytes });
    const decoded = yield* prepareDayFile({
      importId,
      channel: {
        sourceChannelId: channel.sourceChannelId,
        name: channel.name,
        pinnedMessageIds: channel.pinnedMessageIds,
      },
      messages,
      window,
      ctx,
      includeOutsideWindow,
      keepBots: channel.fold,
      ignoreWindow: channel.fold,
    });
    const prepared = withoutDropped(decoded, dropMessageIds);

    yield* writePreparedArchive(target, prepared);

    return prepared.drafts;
  }).pipe(
    Effect.catchTags({
      ZipEntryReadError: skip,
      ZipEntryTooLargeError: skip,
      ExportDecodeError: skip,
    }),
  );
});
