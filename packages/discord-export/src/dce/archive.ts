import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DceArchive, DceFileSummary, DcePlacedSummary, DceSkippedEntry } from "./types.ts";
import { Array, Effect, Either, Option, Order, pipe, Record } from "effect";
import { DceExportMissingError } from "#errors";
import { SNOWFLAKE_ORDER } from "#snowflake";
import { assembleChannels } from "./assemble.ts";
import { decodeDceExport } from "./decode.ts";
import { ensureRawMarkdown } from "./markdownRendered.ts";
import { newestOf, summarizeDceFile, uniqueBy } from "./summary.ts";

const DIRECT_MESSAGES_GUILD_ID = "0";

const MEDIA_DIRECTORY = /(?:^|\/)[^/]*_Files\//;

const isExportCandidate = (name: string) => {
  const baseName = name.slice(name.lastIndexOf("/") + 1);

  return (
    name.toLowerCase().endsWith(".json") &&
    !baseName.startsWith(".") &&
    !name.startsWith("__MACOSX/") &&
    !MEDIA_DIRECTORY.test(name)
  );
};

const skipped = (entryName: string, reason: DceSkippedEntry["reason"]): DceSkippedEntry => ({
  entryName,
  reason,
});

interface ReadDceArchiveOptions {
  readonly archive: ZipArchive;
  readonly maxEntryBytes: number;
}

const scanEntry = ({ archive, maxEntryBytes }: ReadDceArchiveOptions, entryName: string) =>
  archive.readEntry(entryName, { maxBytes: maxEntryBytes }).pipe(
    Effect.flatMap((bytes) => decodeDceExport({ entryName, bytes })),
    Effect.tap(ensureRawMarkdown),
    Effect.map(
      (file): Either.Either<DceFileSummary, DceSkippedEntry> =>
        Either.right(summarizeDceFile(file)),
    ),
    Effect.catchTag("DceExportDecodeError", () =>
      Effect.succeed(Either.left(skipped(entryName, "notAnExport"))),
    ),
  );

const GUILD_FILES_ORDER = Order.combine(
  Order.reverse(
    Order.mapInput(
      Order.number,
      (files: Array.NonEmptyReadonlyArray<DceFileSummary>) => files.length,
    ),
  ),
  Order.mapInput(
    SNOWFLAKE_ORDER,
    (files: Array.NonEmptyReadonlyArray<DceFileSummary>) => Array.headNonEmpty(files).guild.id,
  ),
);

const dedupeById = <A>(items: ReadonlyArray<A>, id: (item: A) => string) =>
  Array.sort(uniqueBy(items, id), Order.mapInput(SNOWFLAKE_ORDER, id));

export const readDceArchive = Effect.fn("discordExport.readDceArchive")(function* (
  options: ReadDceArchiveOptions,
) {
  const candidates = Array.sort(
    Array.filter(
      Array.map(options.archive.entries, (entry) => entry.name),
      isExportCandidate,
    ),
    Order.string,
  );

  const scanned = yield* Effect.forEach(candidates, (entryName) => scanEntry(options, entryName));

  const [notExports, summaries] = Array.separate(scanned);
  const [directMessages, serverFiles] = Array.partition(
    summaries,
    (summary) => summary.guild.id !== DIRECT_MESSAGES_GUILD_ID,
  );

  const guildFiles = yield* pipe(
    Array.sort(
      Record.values(Array.groupBy(serverFiles, (summary) => summary.guild.id)),
      GUILD_FILES_ORDER,
    ),
    Array.head,
    Option.match({
      onNone: () =>
        Effect.fail(
          new DceExportMissingError({ message: "No DiscordChatExporter server export found" }),
        ),
      onSome: Effect.succeed,
    }),
  );

  const { guild } = Array.headNonEmpty(guildFiles);
  const otherServers = Array.filter(serverFiles, (summary) => summary.guild.id !== guild.id);
  const [unsupported, placed] = Array.partitionMap(guildFiles, (summary) =>
    Option.match(summary.info, {
      onNone: () => Either.left(skipped(summary.entryName, "unsupportedChannel")),
      onSome: (info) => Either.right<DcePlacedSummary>({ summary, info }),
    }),
  );
  const kept = Array.map(placed, ({ summary }) => summary);

  yield* Effect.annotateCurrentSpan({
    "discordExport.files": candidates.length,
    "discordExport.channelFiles": placed.length,
  });

  return {
    guild,
    channels: assembleChannels(placed),
    people: dedupeById(
      Array.flatMap(kept, (summary) => summary.people),
      (person) => person.sourceUserId,
    ),
    roles: dedupeById(
      Array.flatMap(kept, (summary) => summary.roles),
      (role) => role.id,
    ),
    customEmoji: dedupeById(
      Array.flatMap(kept, (summary) => summary.customEmoji),
      (emoji) => emoji.id,
    ),
    messageCount: Array.reduce(kept, 0, (total, summary) => total + summary.messageCount),
    invalidCount: Array.reduce(kept, 0, (total, summary) => total + summary.invalidCount),
    newestMessageMs: newestOf(Array.map(kept, (summary) => summary.newestMessageMs)),
    skippedEntries: Array.sort(
      [
        ...notExports,
        ...Array.map(directMessages, (summary) => skipped(summary.entryName, "directMessages")),
        ...Array.map(otherServers, (summary) => skipped(summary.entryName, "otherServer")),
        ...unsupported,
      ],
      Order.mapInput(Order.string, (entry: DceSkippedEntry) => entry.entryName),
    ),
  } satisfies DceArchive;
});
