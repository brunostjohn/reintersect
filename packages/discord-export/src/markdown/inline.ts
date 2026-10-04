import type { InlineNode, InlineStyle } from "./types.ts";
import { Array, Option, pipe } from "effect";

const MAX_TIMESTAMP_MS = 8.64e15;

interface InlineRule {
  readonly key: string;
  readonly pattern: RegExp;
  readonly build: (
    value: string,
    groups: Readonly<Record<string, string>>,
    raw: string,
  ) => InlineNode;
}

const styled = (style: InlineStyle, text: string): InlineNode => ({
  type: "styled",
  style,
  children: parseInline(text),
});

const timestampNode = (seconds: string, style: string | undefined, raw: string): InlineNode => {
  const ms = Number(seconds) * 1000;

  return Math.abs(ms) <= MAX_TIMESTAMP_MS
    ? { type: "timestamp", ms, style: style ?? "f" }
    : { type: "text", text: raw };
};

const RULES: ReadonlyArray<InlineRule> = [
  {
    key: "escaped",
    pattern: /\\(?<escaped>[^0-9A-Za-z\s])/,
    build: (text) => ({ type: "text", text }),
  },
  {
    key: "code",
    pattern: /(?<fence>`+)(?<code>[\s\S]*?[^`])\k<fence>(?!`)/,
    build: (text) => ({ type: "code", text }),
  },
  { key: "user", pattern: /<@!?(?<user>\d+)>/, build: (id) => ({ type: "user", id }) },
  { key: "role", pattern: /<@&(?<role>\d+)>/, build: (id) => ({ type: "role", id }) },
  { key: "channel", pattern: /<#(?<channel>\d+)>/, build: (id) => ({ type: "channel", id }) },
  {
    key: "emojiName",
    pattern: /<a?:(?<emojiName>\w{2,32}):(?<emojiId>\d+)>/,
    build: (name, { emojiId }) => ({ type: "emoji", name, id: emojiId }),
  },
  {
    key: "time",
    pattern: /<t:(?<time>-?\d{1,17})(?::(?<timeStyle>[tTdDfFsSR]))?>/,
    build: (seconds, { timeStyle }, raw) => timestampNode(seconds, timeStyle, raw),
  },
  {
    key: "command",
    pattern: /<\/(?<command>[^:<>\n]+):\d+>/,
    build: (name) => ({ type: "command", name }),
  },
  {
    key: "autolink",
    pattern: /<(?<autolink>(?:https?:\/\/|mailto:)[^\s<>]+)>/,
    build: (href) => ({ type: "url", href }),
  },
  {
    key: "label",
    pattern:
      /\[(?<label>(?:\\[\s\S]|[^\\[\]\n])+)\]\(<?(?<href>https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+)>?\)/,
    build: (label, { href }) => ({ type: "link", href, children: parseInline(label) }),
  },
  {
    key: "url",
    pattern: /(?<url>https?:\/\/[^\s<]+[^<.,:;"')\]\s])/,
    build: (href) => ({ type: "url", href }),
  },
  {
    key: "bold",
    pattern: /\*\*(?<bold>[\s\S]+?)\*\*(?!\*)/,
    build: (text) => styled("bold", text),
  },
  {
    key: "underline",
    pattern: /__(?<underline>[\s\S]+?)__(?!_)/,
    build: (text) => styled("underline", text),
  },
  {
    key: "underscoreItalic",
    pattern: /\b_(?<underscoreItalic>(?:__|\\[\s\S]|[^\\_])+?)_\b/,
    build: (text) => styled("italic", text),
  },
  {
    key: "italic",
    pattern:
      /\*(?=\S)(?<italic>(?:\*\*|\\[\s\S]|\s+(?:\\[\s\S]|[^\s*\\]|\*\*)|[^\s*\\])+?)\*(?!\*)/,
    build: (text) => styled("italic", text),
  },
  {
    key: "strike",
    pattern: /~~(?<strike>[\s\S]+?)~~(?!~)/,
    build: (text) => styled("strike", text),
  },
  {
    key: "spoiler",
    pattern: /\|\|(?<spoiler>[\s\S]+?)\|\|/,
    build: (text) => styled("spoiler", text),
  },
];

const INLINE_TOKEN = new RegExp(Array.map(RULES, (rule) => rule.pattern.source).join("|"), "g");

const tokenNode = (match: RegExpMatchArray): InlineNode => {
  const groups = match.groups ?? {};

  return pipe(
    Array.findFirst(RULES, (rule) => groups[rule.key] !== undefined),
    Option.match({
      onNone: (): InlineNode => ({ type: "text", text: match[0] }),
      onSome: (rule) => rule.build(groups[rule.key], groups, match[0]),
    }),
  );
};

const textNode = (text: string): ReadonlyArray<InlineNode> =>
  text.length === 0 ? [] : [{ type: "text", text }];

const NO_NODES: ReadonlyArray<InlineNode> = [];

const mergeText = (nodes: ReadonlyArray<InlineNode>) =>
  Array.reduce(nodes, NO_NODES, (merged, node): ReadonlyArray<InlineNode> => {
    const previous = Array.last(merged);

    return Option.isSome(previous) && previous.value.type === "text" && node.type === "text"
      ? [...merged.slice(0, -1), { type: "text", text: previous.value.text + node.text }]
      : [...merged, node];
  });

export const parseInline = (text: string) => {
  const matches = Array.fromIterable(text.matchAll(INLINE_TOKEN));

  const { cursor, nodes } = Array.reduce(
    matches,
    { cursor: 0, nodes: Array.empty<InlineNode>() },
    (acc, match) => ({
      cursor: (match.index ?? 0) + match[0].length,
      nodes: [...acc.nodes, ...textNode(text.slice(acc.cursor, match.index)), tokenNode(match)],
    }),
  );

  return mergeText([...nodes, ...textNode(text.slice(cursor))]);
};
