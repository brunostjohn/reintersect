import type { ExportCursor, ExportFeed } from "./types.ts";
import { withUlidTimestamp } from "@reintersect/database/ulid";

export const EXPORT_LAYOUT_VERSION = "v1";

export const START_CURSOR: ExportCursor = { at: "1970-01-01T00:00:00.000Z", key: "" };

const ZERO_ULID = "0".repeat(26);

export const ulidAt = (ms: number) => withUlidTimestamp(ZERO_ULID, ms);

export interface RunPrefixOptions {
  readonly feed: ExportFeed;
  readonly workspace: string;
  readonly run: string;
}

export const runPrefix = ({ feed, workspace, run }: RunPrefixOptions) =>
  `${EXPORT_LAYOUT_VERSION}/${feed}/ws=${workspace}/run=${run}`;

export const partKey = (prefix: string, index: number) =>
  `${prefix}/part-${String(index).padStart(4, "0")}.jsonl.gz`;

export const manifestKey = (prefix: string) => `${prefix}/manifest.json`;
