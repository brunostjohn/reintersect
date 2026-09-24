import type { WriteBackItem } from "#memory/writeBackContext";
import type { WriteBackMention } from "#memory/writeBackMentions";
import { createHash } from "node:crypto";
import { Array, pipe } from "effect";

export const WRITE_BACK_HEADER = "**Reintersect context**";

export const WRITE_BACK_MENTIONS_HEADER = "**Mentioned in**";

const BRACKETS = /[[\]]/gu;
const WHITESPACE_RUN = /\s+/gu;

const commentTitle = (title: string) =>
  title.replace(BRACKETS, "").replace(WHITESPACE_RUN, " ").trim();

const ownerSuffix = ({ kind, owner }: WriteBackItem) => {
  if (!owner) return "";
  return kind === "decision" ? ` (owner: ${owner})` : ` (by ${owner})`;
};

const commentLine = (item: WriteBackItem) => {
  const label = item.kind === "decision" ? "Decision" : "Thread";

  return `- ${label}: [${commentTitle(item.title)}](${item.url})${ownerSuffix(item)}`;
};

const mentionLine = (mention: WriteBackMention) =>
  `- [${commentTitle(mention.title)}](${mention.url})`;

const section = (header: string, lines: ReadonlyArray<string>) =>
  Array.isEmptyReadonlyArray(lines) ? Array.empty<string>() : [[header, "", ...lines].join("\n")];

const contextHeader = (titlePrefix: string) =>
  titlePrefix === "" ? WRITE_BACK_HEADER : `${titlePrefix} ${WRITE_BACK_HEADER}`;

export interface RenderWriteBackCommentOptions {
  readonly items: ReadonlyArray<WriteBackItem>;
  readonly mentions: ReadonlyArray<WriteBackMention>;
  readonly titlePrefix: string;
}

export const renderWriteBackComment = ({
  items,
  mentions,
  titlePrefix,
}: RenderWriteBackCommentOptions) =>
  pipe(
    [
      ...section(contextHeader(titlePrefix), Array.map(items, commentLine)),
      ...section(WRITE_BACK_MENTIONS_HEADER, Array.map(mentions, mentionLine)),
    ],
    Array.join("\n\n"),
  );

export const writeBackContentHash = (body: string) =>
  createHash("sha256").update(body).digest("hex");
