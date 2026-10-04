import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ExportLayout } from "./layout.ts";
import type { SlackIntegrationLog } from "./types.ts";
import { Array, Effect, Option, Predicate, pipe, Record, Schema } from "effect";
import { readEntryText } from "./manifestEntries.ts";
import { lenient } from "./schema.ts";

const UnknownListSchema = Schema.Array(Schema.Unknown);

const isUnknownList = Schema.is(UnknownListSchema);

const EntryListSchema = Schema.parseJson(
  Schema.Union(
    UnknownListSchema,
    Schema.transform(
      Schema.Record({ key: Schema.String, value: Schema.Unknown }),
      UnknownListSchema,
      {
        strict: true,
        decode: (wrapper) =>
          Option.getOrElse(Array.findFirst(Record.values(wrapper), isUnknownList), () => []),
        encode: (entries) => ({ entries }),
      },
    ),
  ),
);

const StringOrNumberSchema = Schema.Union(Schema.String, Schema.Number);

const SlackIntegrationLogSchema = Schema.Struct({
  app_id: lenient(StringOrNumberSchema),
  app_type: lenient(Schema.String),
  service_id: lenient(StringOrNumberSchema),
  service_type: lenient(Schema.String),
  change_type: Schema.String,
  date: lenient(StringOrNumberSchema),
  user_name: lenient(Schema.String),
});

type SlackExportIntegrationLog = typeof SlackIntegrationLogSchema.Type;

const optionalString = (value: string | number | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String), Option.getOrNull);

const toIntegrationLog = (log: SlackExportIntegrationLog): SlackIntegrationLog => ({
  appId: optionalString(log.app_id),
  appType: log.app_type ?? null,
  serviceId: optionalString(log.service_id),
  serviceType: log.service_type ?? null,
  changeType: log.change_type,
  date: pipe(
    Option.fromNullable(log.date),
    Option.map((seconds) => new Date(Number(seconds) * 1000)),
    Option.filter((date) => !Number.isNaN(date.getTime())),
    Option.getOrNull,
  ),
  userName: log.user_name ?? null,
});

interface ReadEntryListOptions {
  readonly archive: ZipArchive;
  readonly entryName: Option.Option<string>;
}

const readEntryList = ({ archive, entryName }: ReadEntryListOptions) =>
  Option.match(entryName, {
    onNone: () => Effect.succeed<ReadonlyArray<unknown>>([]),
    onSome: (name) =>
      readEntryText({ archive, entryName: name }).pipe(
        Effect.flatMap(Schema.decodeUnknown(EntryListSchema)),
        Effect.catchTag("ParseError", () =>
          Effect.logWarning("Ignoring an unreadable Slack export file", { entryName: name }).pipe(
            Effect.as<ReadonlyArray<unknown>>([]),
          ),
        ),
      ),
  });

interface ReadWorkspaceFilesOptions {
  readonly archive: ZipArchive;
  readonly layout: ExportLayout;
}

export const readWorkspaceFiles = Effect.fn("slackExport.readWorkspaceFiles")(function* ({
  archive,
  layout,
}: ReadWorkspaceFilesOptions) {
  const [huddleTranscripts, integrationLogs] = yield* Effect.all([
    readEntryList({ archive, entryName: layout.manifests.huddleTranscripts }),
    readEntryList({ archive, entryName: layout.manifests.integrationLogs }),
  ]);

  return {
    huddleTranscriptCount: Array.filter(huddleTranscripts, Predicate.isRecord).length,
    integrationLogs: pipe(
      integrationLogs,
      Array.filterMap((entry) =>
        Schema.decodeUnknownOption(SlackIntegrationLogSchema, { onExcessProperty: "ignore" })(
          entry,
        ),
      ),
      Array.map(toIntegrationLog),
    ),
  };
});
