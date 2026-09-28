import { FileSystem } from "@effect/platform";
import { Array, Chunk, Effect, Stream } from "effect";
import yazl from "yazl";

const FIXED_MTIME = new Date("2026-01-01T00:00:00Z");

export interface ExportZipDayFile {
  readonly folder: string;
  readonly date: string;
  readonly messages: ReadonlyArray<object>;
}

export interface ExportZipEntry {
  readonly name: string;
  readonly content: string;
}

export interface ExportZipContents {
  readonly root?: string;
  readonly channels?: ReadonlyArray<object>;
  readonly groups?: ReadonlyArray<object>;
  readonly users?: ReadonlyArray<object>;
  readonly dms?: ReadonlyArray<object>;
  readonly mpims?: ReadonlyArray<object>;
  readonly huddleTranscripts?: ReadonlyArray<unknown> | object;
  readonly integrationLogs?: ReadonlyArray<object> | object;
  readonly dayFiles?: ReadonlyArray<ExportZipDayFile>;
  readonly extraEntries?: ReadonlyArray<ExportZipEntry>;
  readonly zip64?: boolean;
}

const manifestEntry = (name: string, values: object | undefined) =>
  values === undefined ? [] : [{ name, content: JSON.stringify(values) }];

const exportEntries = (contents: ExportZipContents) => {
  const root = contents.root ?? "";

  return Array.map(
    [
      ...manifestEntry("channels.json", contents.channels),
      ...manifestEntry("groups.json", contents.groups),
      ...manifestEntry("users.json", contents.users),
      ...manifestEntry("dms.json", contents.dms),
      ...manifestEntry("mpims.json", contents.mpims),
      ...manifestEntry("huddle_transcripts.json", contents.huddleTranscripts),
      ...manifestEntry("integration_logs.json", contents.integrationLogs),
      ...Array.map(contents.dayFiles ?? [], (dayFile) => ({
        name: `${dayFile.folder}/${dayFile.date}.json`,
        content: JSON.stringify(dayFile.messages),
      })),
      ...(contents.extraEntries ?? []),
    ],
    (entry) => ({ ...entry, name: `${root}${entry.name}` }),
  );
};

export const buildExportZip = Effect.fn("slackExport.buildExportZip")(function* (
  contents: ExportZipContents,
) {
  const forceZip64Format = contents.zip64 ?? false;

  const zip = yield* Effect.sync(() => {
    const file = new yazl.ZipFile();

    Array.forEach(exportEntries(contents), (entry) =>
      file.addBuffer(Buffer.from(entry.content), entry.name, {
        mtime: FIXED_MTIME,
        forceZip64Format,
      }),
    );
    file.end({ forceZip64Format, comment: "" });

    return file;
  });

  const chunks = yield* Stream.fromAsyncIterable(zip.outputStream, (cause) => cause).pipe(
    Stream.map((chunk) => (typeof chunk === "string" ? Buffer.from(chunk, "binary") : chunk)),
    Stream.runCollect,
    Effect.orDie,
  );

  return new Uint8Array(Buffer.concat(Chunk.toReadonlyArray(chunks)));
});

interface WriteExportZipOptions {
  readonly path: string;
  readonly contents: ExportZipContents;
}

export const writeExportZip = Effect.fn("slackExport.writeExportZip")(function* ({
  path,
  contents,
}: WriteExportZipOptions) {
  const fs = yield* FileSystem.FileSystem;

  const bytes = yield* buildExportZip(contents);

  yield* fs.writeFile(path, bytes);
});
