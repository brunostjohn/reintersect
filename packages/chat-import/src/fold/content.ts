import type { JSONContent } from "#types";
import { bulletListNode, documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, pipe } from "effect";
import { EPHEMERAL_CHANNEL_PATTERN } from "#proposal/deterministic";
import { inlineToParagraphs } from "#tiptap/blocks";
import { markOf, textNodes, unescapeHtmlEntities } from "#tiptap/text";

export const FOLD_TOP_LEVEL_CAP = 500;

export const FOLD_BOT_REPLY_CAP = 100;

const MAX_TITLE_LENGTH = 80;

const PREFIX_WORDS: Readonly<Record<string, string>> = {
  inc: "Incident",
  proj: "Project",
  rfc: "RFC",
  warroom: "War room",
  "war-room": "War room",
};

const WORD_SEPARATORS = /(?<!\d)[-_]+|[-_]+(?!\d)/g;

const capitalize = (value: string) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

const humanize = (value: string) => value.replace(WORD_SEPARATORS, " ").replace(/\s+/g, " ").trim();

const clipTitle = (value: string) =>
  Array.fromIterable(value).slice(0, MAX_TITLE_LENGTH).join("").trim();

const prefixWord = (prefix: string) => {
  const key = prefix.toLowerCase();

  return PREFIX_WORDS[key] ?? capitalize(key);
};

interface FoldedTitleOptions {
  readonly name: string;
  readonly purpose: string;
}

export const foldedTitleText = ({ name, purpose }: FoldedTitleOptions) => {
  const firstPurposeLine = unescapeHtmlEntities(purpose.split("\n")[0] ?? "").trim();

  return Option.match(Option.fromNullable(EPHEMERAL_CHANNEL_PATTERN.exec(name)), {
    onNone: () => clipTitle(capitalize(humanize(name)) || firstPurposeLine),
    onSome: ([matched, prefix = ""]) => {
      const rest = humanize(name.slice(matched.length));
      const lead = prefixWord(prefix);

      return clipTitle(rest.length > 0 ? `${lead} ${rest}` : firstPurposeLine || lead);
    },
  });
};

interface KeyUpdate {
  readonly plainText: string;
  readonly createdAtMs: number;
}

interface FoldedBodyOptions {
  readonly purpose: string;
  readonly topic: string;
  readonly kickoff: JSONContent | null;
  readonly keyUpdates: ReadonlyArray<KeyUpdate>;
}

const BY_CREATED_AT = Order.mapInput(Order.number, (update: KeyUpdate) => update.createdAtMs);

const keyUpdatesBlock = (keyUpdates: ReadonlyArray<KeyUpdate>) =>
  pipe(
    Array.sort(keyUpdates, BY_CREATED_AT),
    Array.map((update) => update.plainText.replace(/\s+/g, " ").trim()),
    Array.filter((line) => line.length > 0),
    Array.match({
      onEmpty: (): ReadonlyArray<JSONContent> => [],
      onNonEmpty: (lines) => [
        paragraphNode(textNodes("Key updates", [markOf("bold")])),
        bulletListNode(Array.map(lines, (line) => textNodes(line))),
      ],
    }),
  );

export const buildFoldedBody = ({ purpose, topic, kickoff, keyUpdates }: FoldedBodyOptions) => {
  const intro = unescapeHtmlEntities(purpose.trim() || topic.trim());

  return documentNode([
    ...inlineToParagraphs(textNodes(intro)),
    ...(kickoff?.content ?? []),
    ...keyUpdatesBlock(keyUpdates),
  ]);
};
