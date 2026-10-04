import type { ZipFixtureEntry } from "@reintersect/chat-import/testing";
import { buildZip, writeZip } from "@reintersect/chat-import/testing";
import { Array } from "effect";

export interface ExportZipDayFile {
  readonly folder: string;
  readonly date: string;
  readonly messages: ReadonlyArray<object>;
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
  readonly extraEntries?: ReadonlyArray<ZipFixtureEntry>;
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

export const buildExportZip = (contents: ExportZipContents) =>
  buildZip({ entries: exportEntries(contents), zip64: contents.zip64 });

interface WriteExportZipOptions {
  readonly path: string;
  readonly contents: ExportZipContents;
}

export const writeExportZip = ({ path, contents }: WriteExportZipOptions) =>
  writeZip({ path, entries: exportEntries(contents), zip64: contents.zip64 });
