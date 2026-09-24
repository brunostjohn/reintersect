import { createReadStream } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createGunzip } from "node:zlib";
import { REDACTION_MARKER, SECRET_PATTERNS } from "./manifest";

const GLOBAL_SECRET_PATTERNS = SECRET_PATTERNS.map((pattern) => new RegExp(pattern.source, "g"));

const args = process.argv.slice(2);

export const optionValue = (name: string) => {
  const inline = args.find((value) => value.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);

  const index = args.indexOf(name);
  const next = index < 0 ? undefined : args[index + 1];

  return next?.startsWith("--") ? undefined : next;
};

export const cacheDirectory = (name: string) =>
  join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "reintersect", "snapshots", name);

export const redactSecrets = (line: string) =>
  GLOBAL_SECRET_PATTERNS.reduce(
    (current, pattern) => current.replace(pattern, REDACTION_MARKER),
    line,
  );

export const rowId = (line: string) => {
  const parsed: unknown = JSON.parse(line);
  return parsed !== null && typeof parsed === "object" && "id" in parsed
    ? String(parsed.id)
    : "(no id)";
};

export const countLines = async (path: string) => {
  const gunzip = createReadStream(path).pipe(createGunzip());
  const counted = { lines: 0 };

  for await (const chunk of gunzip) {
    for (const byte of chunk as Uint8Array) if (byte === 10) counted.lines += 1;
  }

  return counted.lines;
};
