import type { TagAttrs, VisualBlockTagName, VisualTag, VisualTagName } from "./types.ts";
import { Array, Option, pipe, Record, Schema, String } from "effect";

export const MAX_REPLY_CARDS = 3;

export const MAX_REPLY_BLOCKS = 2;

export const VISUAL_BLOCK_TAGS = [
  "Chart",
  "Stats",
  "Facts",
  "Callout",
  "Steps",
  "Items",
] as const satisfies ReadonlyArray<VisualBlockTagName>;

const VisualTagNameSchema: Schema.Schema<VisualTagName> = Schema.Literal(
  "Card",
  "Quote",
  ...VISUAL_BLOCK_TAGS,
);

const VisualBlockTagNameSchema: Schema.Schema<VisualBlockTagName> = Schema.Literal(
  ...VISUAL_BLOCK_TAGS,
);

const ATTRS = `(?:"[^"]*"|'[^']*'|\\{[^}]*\\}|[^"'{}<>])*`;

const VISUAL_TAG = new RegExp(
  `<(Card|Quote)\\b(${ATTRS})(?:\\/>|>(?:[^<]*<\\/\\1\\s*>)?)|<(${VISUAL_BLOCK_TAGS.join("|")})\\b(${ATTRS})(?:\\/>|>([\\s\\S]*?)<\\/\\3\\s*>)`,
  "g",
);

const FENCED_CODE = /```[\s\S]*?```/g;

const TAG_ATTRIBUTE = /([A-Za-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/g;

const BRACED_STRING = /^(["'])([\s\S]*)\1$/;

const ANY_TAG = /<[^<>]*>/g;

const ENTITIES: ReadonlyArray<readonly [string, string]> = [
  ["&quot;", '"'],
  ["&#39;", "'"],
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&nbsp;", " "],
  ["&amp;", "&"],
];

export const unescapeEntities = (value: string) =>
  Array.reduce(ENTITIES, value, (text, [entity, character]) => text.replaceAll(entity, character));

const bracedValue = (value: string) =>
  Option.match(Option.fromNullable(BRACED_STRING.exec(value.trim())), {
    onNone: () => value.trim(),
    onSome: ([, , inner]) => inner ?? "",
  });

export const parseTagAttrs = (source: string) =>
  Record.fromEntries(
    Array.map(
      Array.fromIterable(source.matchAll(TAG_ATTRIBUTE)),
      ([, key, double, single, braced]) => [
        key ?? "",
        unescapeEntities(double ?? single ?? bracedValue(braced ?? "")),
      ],
    ),
  );

export const tagAttr = (attrs: TagAttrs, name: string) =>
  pipe(Record.get(attrs, name), Option.map(String.trim), Option.filter(String.isNonEmpty));

const fencedRanges = (markdown: string) =>
  Array.map(Array.fromIterable(markdown.matchAll(FENCED_CODE)), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));

const visualTagOf = (match: RegExpExecArray) => {
  const [source, selfName, selfAttrs, blockName, blockAttrs, inner] = match;

  return Option.map(
    Schema.decodeUnknownOption(VisualTagNameSchema)(selfName ?? blockName),
    (name): VisualTag => ({
      name,
      attrs: parseTagAttrs(selfAttrs ?? blockAttrs ?? ""),
      inner: inner ?? "",
      index: match.index,
      length: source.length,
    }),
  );
};

export const scanVisualTags = (markdown: string) => {
  const fences = fencedRanges(markdown);

  return pipe(
    Array.fromIterable(markdown.matchAll(VISUAL_TAG)),
    Array.filter(
      ({ index }) => !Array.some(fences, ({ start, end }) => index >= start && index < end),
    ),
    Array.filterMap(visualTagOf),
  );
};

export const blockTagNameOf = (tag: VisualTag) =>
  Schema.decodeUnknownOption(VisualBlockTagNameSchema)(tag.name);

export const pairedChildren = (inner: string, name: string) =>
  Array.map(
    Array.fromIterable(
      inner.matchAll(new RegExp(`<${name}\\b(${ATTRS})>([\\s\\S]*?)<\\/${name}\\s*>`, "g")),
    ),
    ([, attrs, content]) => ({ attrs: parseTagAttrs(attrs ?? ""), inner: content ?? "" }),
  );

export const selfClosingChildren = (inner: string, name: string) =>
  Array.map(
    Array.fromIterable(inner.matchAll(new RegExp(`<${name}\\b(${ATTRS})\\/?>`, "g"))),
    ([, attrs]) => ({ attrs: parseTagAttrs(attrs ?? ""), inner: "" }),
  );

export const strippedText = (text: string) =>
  pipe(unescapeEntities(text.replace(ANY_TAG, " ")), String.replace(/\s+/g, " "), String.trim);

export const tagNumber = (attrs: TagAttrs, name: string) =>
  Option.flatMap(tagAttr(attrs, name), (raw) =>
    Option.filter(
      Schema.decodeUnknownOption(Schema.NumberFromString)(raw.replace(/^\+/, "")),
      Number.isFinite,
    ),
  );
