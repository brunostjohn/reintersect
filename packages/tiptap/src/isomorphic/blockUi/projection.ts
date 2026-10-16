import type { BlockUiDocument, BlockUiNode, BlockUiTextContext } from "./types.ts";
import { Array, Option, Predicate, pipe, Record, Schema, String } from "effect";
import { choiceText } from "#isomorphic/blockUi/nodes/leafText.ts";
import { BLOCK_UI_LEAF_TEXT } from "#isomorphic/blockUi/nodes/text.ts";
import { emojiNodeText } from "#isomorphic/emoji.ts";
import { mentionRawText } from "#isomorphic/mention/schema.ts";
import { ChoiceAttrsSchema } from "./attrs";
import { sanitizeBlockUiDocument } from "./sanitize.ts";

type ContainerText = (attrs: ProjectionAttrs, parts: ReadonlyArray<string>) => string;

type NodeAttrs = NonNullable<BlockUiNode["attrs"]>;

const ProjectionAttrsSchema = Schema.Struct({
  label: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  by: Schema.optional(Schema.String),
  at: Schema.optional(Schema.String),
  input: Schema.optional(Schema.String),
  results: Schema.optional(Schema.String),
  count: Schema.optional(Schema.Number),
  level: Schema.optional(Schema.Literal(1, 2, 3)),
  start: Schema.optional(Schema.Number),
});

type ProjectionAttrs = typeof ProjectionAttrsSchema.Type;

const INLINE_ATOM_TEXT: { readonly [type: string]: (attrs: NodeAttrs) => string } = {
  ...BLOCK_UI_LEAF_TEXT,
  hardBreak: () => "\n",
  mention: mentionRawText,
  emoji: ({ name }) => emojiNodeText(name ?? null),
};

const nonEmpty = (parts: ReadonlyArray<string>) => Array.filter(parts, String.isNonEmpty);

const joined =
  (separator: string): ContainerText =>
  (_, parts) =>
    Array.join(nonEmpty(parts), separator);

const titled =
  (title: (attrs: ProjectionAttrs) => string | undefined): ContainerText =>
  (attrs, parts) =>
    Array.join(nonEmpty([title(attrs) ?? "", ...parts]), "\n");

const prefixedLines = (prefix: string, text: string, rest = prefix) =>
  Array.join(
    Array.map(String.split(text, "\n"), (line, index) => `${index === 0 ? prefix : rest}${line}`),
    "\n",
  );

const CONTAINER_TEXT: { readonly [type: string]: ContainerText } = {
  paragraph: joined(""),
  heading: ({ level = 1 }, parts) => `${"#".repeat(level)} ${Array.join(parts, "")}`,
  codeBlock: (_, parts) => `\`\`\`\n${Array.join(parts, "")}\n\`\`\``,
  blockquote: (_, parts) => prefixedLines("> ", Array.join(nonEmpty(parts), "\n")),
  bulletList: (_, parts) =>
    Array.join(
      Array.map(parts, (item) => prefixedLines("- ", item, "  ")),
      "\n",
    ),
  orderedList: ({ start = 1 }, parts) =>
    Array.join(
      Array.map(parts, (item, index) => prefixedLines(`${start + index}. `, item, "   ")),
      "\n",
    ),
  uiText: joined(""),
  uiHeaderLeading: joined(""),
  uiHeaderTitle: joined(""),
  uiHeaderTrailing: joined(""),
  uiItemLeading: joined(""),
  uiItemTitle: joined(""),
  uiItemDescription: joined(""),
  uiItemTrailing: joined(""),
  uiMetaItem: joined(""),
  uiFact: ({ label = "" }, parts) => `${label}: ${Array.join(parts, "")}`,
  uiHeader: joined(" "),
  uiRow: joined(" "),
  uiActions: joined(" "),
  uiMetaList: joined(" · "),
  uiItem: (_, parts) => `- ${Array.join(nonEmpty(parts), " · ")}`,
  uiMenu: ({ label = "" }, parts) => `${label}: ${Array.join(nonEmpty(parts), " ")}`,
  uiSection: titled(({ title }) => title),
  uiCallout: titled(({ title }) => title),
  uiTabs: titled(({ label }) => label),
  uiTab: titled(({ label = "", count }) => `${label}${count === undefined ? "" : ` (${count})`}:`),
  uiChoiceGroup: titled(({ label }) => (label === undefined ? undefined : `${label}:`)),
  uiQuote: ({ by, at }, parts) =>
    Array.join(
      nonEmpty([
        prefixedLines("> ", Array.join(nonEmpty(parts), "\n")),
        Array.join(nonEmpty([by ?? "", at ?? ""]), ", "),
      ]),
      "\n",
    ),
};

const projectionAttrs = (node: BlockUiNode) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ProjectionAttrsSchema)(node.attrs ?? {}),
    (): ProjectionAttrs => ({}),
  );

const markedText = (node: BlockUiNode) => {
  const text = node.text ?? "";
  const marks = node.marks ?? [];
  const coded = Array.some(marks, (mark) => mark.type === "code") ? `\`${text}\`` : text;

  return Option.match(
    Array.findFirst(marks, (mark) => mark.type === "link"),
    { onNone: () => coded, onSome: (link) => `[${coded}](${link.attrs?.href})` },
  );
};

const choiceCount = (choice: BlockUiNode, group: BlockUiNode, context: BlockUiTextContext) =>
  pipe(
    Schema.decodeUnknownOption(ChoiceAttrsSchema)(choice.attrs ?? {}),
    Option.map((attrs) => {
      const { input = "", results } = projectionAttrs(group);
      const tally = Option.fromNullable(context.tallies?.[input]?.[attrs.value]);

      return choiceText(
        attrs,
        results === "host" && context.tallies !== undefined
          ? Option.orElse(tally, () => Option.some(0))
          : Option.filter(Option.fromNullable(attrs.count), () => results === "integration"),
      );
    }),
    Option.getOrElse(() => ""),
  );

interface NodeTextOptions {
  readonly node: BlockUiNode;
  readonly parent: BlockUiNode;
  readonly context: BlockUiTextContext;
}

const nodeText = ({ node, parent, context }: NodeTextOptions): string => {
  if (Predicate.isNotNullable(node.attrs?.audience)) return "";
  if (node.type === "text") return markedText(node);
  if (node.type === "uiChoice") return choiceCount(node, parent, context);

  const atomText = Record.get(INLINE_ATOM_TEXT, node.type);
  if (Option.isSome(atomText)) return atomText.value(node.attrs ?? {});

  const parts = Array.map(node.content ?? [], (child) =>
    nodeText({ node: child, parent: node, context }),
  );

  return pipe(
    Record.get(CONTAINER_TEXT, node.type),
    Option.match({
      onNone: () => Array.join(nonEmpty(parts), "\n"),
      onSome: (format) => format(projectionAttrs(node), parts),
    }),
  );
};

export const blockUiText = (
  document: BlockUiDocument,
  context: BlockUiTextContext = { viewerless: true },
) => {
  const root = sanitizeBlockUiDocument(document);

  return nodeText({ node: root, parent: root, context }).trim();
};
