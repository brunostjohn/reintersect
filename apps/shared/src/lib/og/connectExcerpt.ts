import { emojiNodeCharacter } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Match, Option, pipe, Schema, String } from "effect";

const EXCERPT_LIMIT = 220;

const ELLIPSIS = "…";

const QUOTED_NODE_TYPES: ReadonlyArray<string | undefined> = ["quote", "blockquote"];

interface ExcerptNode {
  readonly type?: string | undefined;
  readonly text?: string | undefined;
  readonly attrs?: { readonly [key: string]: unknown } | undefined;
  readonly content?: ReadonlyArray<ExcerptNode> | undefined;
}

const ExcerptNodeSchema: Schema.Schema<ExcerptNode> = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  attrs: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  content: Schema.optional(Schema.Array(Schema.suspend(() => ExcerptNodeSchema))),
});

const MentionAttrsSchema = Schema.Struct({
  itemType: Schema.String,
  text: Schema.NonEmptyTrimmedString,
});

const mentionText = (attrs: ExcerptNode["attrs"]) =>
  Option.match(Schema.decodeUnknownOption(MentionAttrsSchema)(attrs), {
    onNone: () => "",
    onSome: ({ itemType, text }) => (itemType === "person" ? `@${text}` : text),
  });

const nodeText = (node: ExcerptNode): string =>
  Match.value(node.type).pipe(
    Match.when("text", () => node.text ?? ""),
    Match.when("mention", () => mentionText(node.attrs)),
    Match.when("emoji", () => Option.getOrElse(emojiNodeCharacter(node.attrs?.name), () => "")),
    Match.when("hardBreak", () => " "),
    Match.when(
      (type) => Array.contains(QUOTED_NODE_TYPES, type),
      () => " ",
    ),
    Match.orElse(() =>
      Option.match(Option.fromNullable(node.content), {
        onNone: () => "",
        onSome: (content) => `${Array.join(Array.map(content, nodeText), "")} `,
      }),
    ),
  );

const clip = (text: string) => {
  const characters = Array.fromIterable(text);

  if (characters.length <= EXCERPT_LIMIT) return text;

  const head = Array.join(Array.take(characters, EXCERPT_LIMIT - 1), "");

  return `${head.replace(/\s+\S*$/u, "")}${ELLIPSIS}`;
};

export const connectExcerpt = (document: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ExcerptNodeSchema)(document),
    Option.map((node) => nodeText(node).replace(/\s+/gu, " ").trim()),
    Option.filter(String.isNonEmpty),
    Option.map(clip),
  );
