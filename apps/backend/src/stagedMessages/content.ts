import type { JSONContent } from "@tiptap/core";
import { getContentStatus } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array } from "effect";

interface StagedSendContent {
  readonly content: JSONContent;
  readonly uploadStaged?: boolean | undefined;
  readonly stagedUploads?: ReadonlyArray<unknown> | undefined;
}

export const stagedSendContentIssue = ({
  content,
  uploadStaged,
  stagedUploads,
}: StagedSendContent) =>
  (uploadStaged === true && Array.isNonEmptyReadonlyArray(stagedUploads ?? [])) ||
  !getContentStatus(content).isEmpty ||
  "Content is empty";
