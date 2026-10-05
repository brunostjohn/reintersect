import type { DeepPartial } from "ai";
import type { CodingToolPart, FileChangeStatus } from "./codingActivity";
import { getFileChangeOutput } from "./codingActivity";

interface FileChangeFields {
  path: string;
  status: FileChangeStatus;
  previousPath?: string;
  binary: boolean;
  additions: number;
  deletions: number;
}

export interface FileChange extends FileChangeFields {
  patch: string;
  beforeHash?: string;
  afterHash?: string;
  snippet?: boolean;
}

export interface FileChangePreview extends FileChangeFields {
  hasHunks: boolean;
}

export type FileChangeEntry = DeepPartial<FileChange | FileChangePreview> &
  Pick<FileChangeFields, "path" | "status">;

export const fileChangeHasHunks = (change: FileChangeEntry) => {
  if ("patch" in change) return change.patch?.includes("@@") ?? false;

  return "hasHunks" in change && change.hasHunks === true;
};

export interface FileChangeDetailOptions {
  change: FileChangeEntry;
  detail: CodingToolPart | undefined;
}

const fullFileChange = ({ change, detail }: FileChangeDetailOptions) => {
  if ("patch" in change) return change;

  const match = (detail && getFileChangeOutput(detail))?.changes.find(
    (candidate) =>
      candidate.path === change.path &&
      candidate.status === change.status &&
      candidate.previousPath === change.previousPath,
  );

  return match && "patch" in match ? match : undefined;
};

export const fileChangePatch = (options: FileChangeDetailOptions) => fullFileChange(options)?.patch;

export const fileChangeSnippet = (options: FileChangeDetailOptions) =>
  fullFileChange(options)?.snippet ?? false;
