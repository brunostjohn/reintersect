import { unzipSync, type Zippable, zipSync } from "fflate";

export const FIXTURE_MTIME = new Date(1980, 0, 1, 12);

const STORED_ENTRIES: ReadonlyArray<string> = ["mimetype"];

export const zipEntries = (entries: Record<string, string | Uint8Array>) => {
  const encoder = new TextEncoder();

  const zippable: Zippable = Object.fromEntries(
    Object.entries(entries).map(([name, data]) => [
      name,
      [
        typeof data === "string" ? encoder.encode(data) : data,
        { level: STORED_ENTRIES.includes(name) ? 0 : 6 },
      ],
    ]),
  );

  return zipSync(zippable, { mtime: FIXTURE_MTIME });
};

export const normalizeZip = (bytes: Uint8Array) => zipEntries(unzipSync(bytes));
