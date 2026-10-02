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
}

export interface FileChangePreview extends FileChangeFields {
  hasHunks: boolean;
}

export type FileChangeEntry = FileChange | FileChangePreview;

export const fileChangeHasHunks = (change: FileChangeEntry) =>
  "patch" in change ? change.patch.includes("@@") : change.hasHunks;

export interface FileChangePatchOptions {
  change: FileChangeEntry;
  detail: CodingToolPart | undefined;
}

export const fileChangePatch = ({ change, detail }: FileChangePatchOptions) => {
  if ("patch" in change) return change.patch;

  const match = (detail && getFileChangeOutput(detail))?.changes.find(
    (candidate) =>
      candidate.path === change.path &&
      candidate.status === change.status &&
      candidate.previousPath === change.previousPath,
  );

  return match && "patch" in match ? match.patch : undefined;
};
