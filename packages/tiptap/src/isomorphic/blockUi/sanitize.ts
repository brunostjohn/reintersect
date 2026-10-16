import type {
  BlockUiDocument,
  BlockUiMark,
  BlockUiNode,
  BlockUiValidationOptions,
} from "./types.ts";
import { Array, HashSet, Match, Option, pipe, Record, Schema } from "effect";
import { BLOCK_UI_CATALOG_VERSION, LinkHrefSchema } from "./attrs";
import { acceptsAudience } from "./audience.ts";
import {
  BLOCK_UI_INLINE_NODES,
  BLOCK_UI_LEAF_NODES,
  BLOCK_UI_MARKS,
  BLOCK_UI_NODES,
  BLOCK_UI_REUSED_NODES,
  BLOCK_UI_REUSED_TEXTBLOCK_NODES,
  BLOCK_UI_ROOT,
  BLOCK_UI_TEXTBLOCK_NODES,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "./names.ts";

interface JsonRecord {
  readonly [key: string]: unknown;
}

interface SanitizeContext {
  readonly parentType: string;
  readonly stored: boolean;
}

const KNOWN_NODES = HashSet.make(...BLOCK_UI_NODES, ...BLOCK_UI_REUSED_NODES);
const KNOWN_MARKS = HashSet.make(...BLOCK_UI_MARKS);
const ATOM_NODES = HashSet.make(
  ...BLOCK_UI_LEAF_NODES,
  ...BLOCK_UI_INLINE_NODES,
  "hardBreak",
  "mention",
  "emoji",
);
const INLINE_PARENTS = HashSet.make(
  ...BLOCK_UI_TEXTBLOCK_NODES,
  ...BLOCK_UI_REUSED_TEXTBLOCK_NODES,
);
const IMAGE_SOURCE_KEYS = HashSet.make("src", "avatarSrc");

const decodeRecord = Schema.decodeUnknownOption(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);
const decodeArray = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown));
const decodeString = Schema.decodeUnknownOption(Schema.String);
const decodeText = Schema.decodeUnknownOption(Schema.NonEmptyString);
const isSafeHref = Schema.is(LinkHrefSchema);

const recordField = (record: JsonRecord, key: string) =>
  Option.flatMap(Option.fromNullable(record[key]), decodeRecord);

const attrsOf = (record: JsonRecord) =>
  Option.match(recordField(record, "attrs"), {
    onNone: () => ({}),
    onSome: (attrs) => ({ attrs }),
  });

const sanitizeMark = (value: unknown): Option.Option<BlockUiMark> =>
  pipe(
    decodeRecord(value),
    Option.flatMap((record) =>
      pipe(
        decodeString(record.type),
        Option.filter((type) => HashSet.has(KNOWN_MARKS, type)),
        Option.map((type): BlockUiMark => ({ type, ...attrsOf(record) })),
      ),
    ),
    Option.filter((mark) => mark.type !== "link" || isSafeHref(mark.attrs?.href)),
  );

const marksOf = (record: JsonRecord) =>
  pipe(
    decodeArray(record.marks),
    Option.map(Array.filterMap(sanitizeMark)),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.match({ onNone: () => ({}), onSome: (marks) => ({ marks }) }),
  );

const childrenOf = (record: JsonRecord, context: SanitizeContext): ReadonlyArray<BlockUiNode> =>
  pipe(
    decodeArray(record.content),
    Option.getOrElse(() => Array.empty<unknown>()),
    Array.filterMap((child) => sanitizeNode(child, context)),
  );

const isUnknownNode = (type: string) => type === BLOCK_UI_ROOT || !HashSet.has(KNOWN_NODES, type);

const strippedValue = (value: unknown): unknown =>
  Option.match(decodeArray(value), {
    onSome: Array.map(strippedValue),
    onNone: () =>
      Option.match(decodeRecord(value), { onNone: () => value, onSome: withoutImageSources }),
  });

const withoutImageSources = (record: JsonRecord): JsonRecord =>
  Record.map(
    Record.filter(record, (_, key) => !HashSet.has(IMAGE_SOURCE_KEYS, key)),
    strippedValue,
  );

interface KnownNodeOptions {
  readonly record: JsonRecord;
  readonly type: string;
  readonly context: SanitizeContext;
}

const placedAttrsOf = ({ record, type, context }: KnownNodeOptions) =>
  Option.match(recordField(record, "attrs"), {
    onNone: () => ({}),
    onSome: (attrs) => {
      const placed = acceptsAudience(type, context.parentType)
        ? attrs
        : Record.remove(attrs, "audience");

      return { attrs: context.stored ? withoutImageSources(placed) : placed };
    },
  });

const sanitizeKnown = (options: KnownNodeOptions) => {
  const { record, type, context } = options;
  const childContext = { ...context, parentType: type };

  return HashSet.has(ATOM_NODES, type)
    ? { type, ...placedAttrsOf(options), ...marksOf(record) }
    : {
        type,
        ...placedAttrsOf(options),
        ...marksOf(record),
        content: childrenOf(record, childContext),
      };
};

const sanitizeNode = (value: unknown, context: SanitizeContext): Option.Option<BlockUiNode> =>
  Option.flatMap(decodeRecord(value), (record) =>
    Option.flatMap(decodeString(record.type), (type) =>
      Match.value(type).pipe(
        Match.when("text", () =>
          Option.map(decodeText(record.text), (text) => ({ type, text, ...marksOf(record) })),
        ),
        Match.when(isUnknownNode, () =>
          Option.some({
            type: HashSet.has(INLINE_PARENTS, context.parentType)
              ? BLOCK_UI_UNSUPPORTED_INLINE
              : BLOCK_UI_UNSUPPORTED,
          }),
        ),
        Match.orElse(() => Option.some(sanitizeKnown({ record, type, context }))),
      ),
    ),
  );

export const sanitizeBlockUiDocument = (
  json: unknown,
  { stored = false }: BlockUiValidationOptions = {},
): BlockUiDocument => {
  const root = Option.getOrElse(decodeRecord(json), (): JsonRecord => ({}));

  return {
    type: BLOCK_UI_ROOT,
    attrs: {
      catalog: BLOCK_UI_CATALOG_VERSION,
      summary: pipe(
        recordField(root, "attrs"),
        Option.flatMap((attrs) => decodeString(attrs.summary)),
        Option.getOrElse(() => ""),
      ),
    },
    content: childrenOf(root, { parentType: BLOCK_UI_ROOT, stored }),
  };
};
