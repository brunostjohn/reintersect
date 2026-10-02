import { buildSortPath, deterministicUlid } from "#ulid";

export const TRANSCRIPT_FOOTER_ANCHOR = 2_147_483_647;

const transcriptChildUlid = (messageId: string, anchor: number) =>
  deterministicUlid(anchor, messageId);

export interface TranscriptChildSortPathOptions {
  parentSortPath: string;
  messageId: string;
  anchor: number;
}

export const transcriptChildSortPath = ({
  parentSortPath,
  messageId,
  anchor,
}: TranscriptChildSortPathOptions) =>
  buildSortPath(parentSortPath, transcriptChildUlid(messageId, anchor));

export interface TranscriptChildIdOptions {
  parentId: string;
  messageId: string;
  anchor: number;
}

export const transcriptChildId = ({ parentId, messageId, anchor }: TranscriptChildIdOptions) =>
  `${parentId}${transcriptChildUlid(messageId, anchor)}`;

export const transcriptSegmentKey = (messageId: string, anchor: number) => `${messageId}:${anchor}`;

export const transcriptItemId = (messageId: string, partIndex: number) =>
  `${messageId}:${partIndex}`;
