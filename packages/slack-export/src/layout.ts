import type { ZipEntryInfo } from "@reintersect/chat-import/zip";
import type { DayFile } from "./types.ts";
import { Array, Option, Order, pipe, Schema } from "effect";

const MANIFEST_ENTRY =
  /^((?:[^/]+\/)?)(channels|groups|users|dms|mpims|huddle_transcripts|integration_logs)\.json$/;
const DAY_FILE_ENTRY = /^([^/]+)\/(\d{4}-\d{2}-\d{2})\.json$/;
const DIRECT_MESSAGE_FOLDER = /^D[A-Z0-9]{6,}$/;
const IGNORED_FOLDER = /^(?:mpdm-.*|__MACOSX)$/;

const ManifestKindSchema = Schema.Literal(
  "channels",
  "groups",
  "users",
  "dms",
  "mpims",
  "huddle_transcripts",
  "integration_logs",
);

type ManifestKind = typeof ManifestKindSchema.Type;

const manifestMatches = (names: ReadonlyArray<string>) =>
  Array.filterMap(names, (name) =>
    Option.fromNullable(MANIFEST_ENTRY.exec(name)).pipe(
      Option.flatMap(([, root = "", kind]) =>
        Option.map(Schema.decodeUnknownOption(ManifestKindSchema)(kind), (decoded) => ({
          name,
          root,
          kind: decoded,
        })),
      ),
    ),
  );

export const classifyExportEntries = (entries: ReadonlyArray<ZipEntryInfo>) => {
  const names = Array.map(entries, (entry) => entry.name);
  const manifests = manifestMatches(names);

  const root = pipe(
    Array.map(manifests, (manifest) => manifest.root),
    Array.sort(Order.mapInput(Order.number, (value: string) => value.length)),
    Array.head,
    Option.getOrElse(() => ""),
  );

  const manifestEntry = (kind: ManifestKind) =>
    pipe(
      Array.findFirst(manifests, (manifest) => manifest.kind === kind && manifest.root === root),
      Option.map((manifest) => manifest.name),
    );

  const folderFiles = Array.filterMap(names, (name) =>
    pipe(
      Option.liftPredicate(name, (value) => value.startsWith(root)),
      Option.flatMap((value) => Option.fromNullable(DAY_FILE_ENTRY.exec(value.slice(root.length)))),
      Option.filter(([, folder = ""]) => !IGNORED_FOLDER.test(folder)),
      Option.map(([, folder = "", date = ""]): DayFile => ({ folder, date, entryName: name })),
    ),
  );

  const [dayFiles, dmDayFiles] = Array.partition(folderFiles, (dayFile) =>
    DIRECT_MESSAGE_FOLDER.test(dayFile.folder),
  );

  return {
    manifests: {
      channels: manifestEntry("channels"),
      groups: manifestEntry("groups"),
      users: manifestEntry("users"),
      dms: manifestEntry("dms"),
      mpims: manifestEntry("mpims"),
      huddleTranscripts: manifestEntry("huddle_transcripts"),
      integrationLogs: manifestEntry("integration_logs"),
    },
    dayFiles,
    dmDayFiles,
  };
};

export type ExportLayout = ReturnType<typeof classifyExportEntries>;
