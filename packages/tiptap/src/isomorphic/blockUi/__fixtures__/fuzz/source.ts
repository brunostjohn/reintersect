import type { BlockUiMark, BlockUiNode } from "#isomorphic/blockUi/types.ts";
import type { FuzzAudienceSlot, FuzzedBlock } from "./types.ts";
import { Array, Option, Predicate, Record } from "effect";
import { BLOCK_UI_AUDIENCE_SLOT } from "#isomorphic/blockUi/names.ts";

const INDENT = "  ";

const PLAIN_TEXT = /^[A-Za-z0-9][A-Za-z0-9 .,:;!?'()%+#@/_-]*$/u;
const PLAIN_ATTR = /^[\x20\x21\x23-\x5b\x5d-\x7e]*$/u;

const TAGS: { readonly [type: string]: string } = {
  uiBlock: "Block",
  paragraph: "p",
  bulletList: "ul",
  orderedList: "ol",
  listItem: "li",
  blockquote: "blockquote",
  codeBlock: "pre",
  hardBreak: "br",
  mention: "Mention",
  emoji: "Emoji",
};

const MARK_TAGS: { readonly [type: string]: string } = {
  bold: "b",
  italic: "i",
  strike: "s",
  code: "code",
  link: "a",
};

const tagOf = (node: BlockUiNode) =>
  node.type === "heading"
    ? `h${String(node.attrs?.level ?? 1)}`
    : (TAGS[node.type] ?? node.type.replace(/^ui/u, ""));

const attrSource = ([key, value]: readonly [string, unknown]) =>
  Predicate.isString(value) && PLAIN_ATTR.test(value)
    ? `${key}="${value}"`
    : `${key}={${JSON.stringify(value)}}`;

const attrsSource = (attrs: { readonly [key: string]: unknown } | undefined, omit: string) =>
  Array.join(
    Array.map(
      Record.toEntries(
        Record.filter(attrs ?? {}, (value, key) => key !== omit && value !== undefined),
      ),
      (entry) => ` ${attrSource(entry)}`,
    ),
    "",
  );

const textSource = (text: string) => (PLAIN_TEXT.test(text) ? text : `{${JSON.stringify(text)}}`);

const markedSource = (text: string, marks: ReadonlyArray<BlockUiMark>) =>
  Array.reduceRight(marks, textSource(text), (inner, mark) => {
    const tag = MARK_TAGS[mark.type] ?? mark.type;

    return `<${tag}${attrsSource(mark.attrs, "")}>${inner}</${tag}>`;
  });

interface LinesOptions {
  readonly node: BlockUiNode;
  readonly depth: number;
  readonly slots: ReadonlyArray<FuzzAudienceSlot>;
}

const audienceOf = ({ slot, visible }: FuzzAudienceSlot) =>
  visible ? slot : `${slot} (hidden from this viewer)`;

const heldBy = (node: BlockUiNode, slots: ReadonlyArray<FuzzAudienceSlot>) =>
  node.type === BLOCK_UI_AUDIENCE_SLOT
    ? Array.findFirst(slots, ({ slot }) => slot === node.attrs?.slot)
    : Option.none();

const nodeLines = ({ node, depth, slots }: LinesOptions): ReadonlyArray<string> => {
  const pad = INDENT.repeat(depth);

  if (node.type === "text") return [`${pad}${markedSource(node.text ?? "", node.marks ?? [])}`];

  return Option.match(heldBy(node, slots), {
    onSome: (held) =>
      Array.flatMap(held.tree.content, (child) =>
        nodeLines({
          node: { ...child, attrs: { ...child.attrs, audience: audienceOf(held) } },
          depth,
          slots,
        }),
      ),
    onNone: () => {
      const tag = tagOf(node);
      const open = `${pad}<${tag}${attrsSource(node.attrs, node.type === "heading" ? "level" : "")}`;

      return Option.match(Option.liftPredicate(node.content ?? [], Array.isNonEmptyReadonlyArray), {
        onNone: () => [`${open} />`],
        onSome: (children) => [
          `${open}>`,
          ...Array.flatMap(children, (child) =>
            nodeLines({ node: child, depth: depth + 1, slots }),
          ),
          `${pad}</${tag}>`,
        ],
      });
    },
  });
};

export const fuzzBlockSource = ({ seed, mode, profile, document, slots }: FuzzedBlock) =>
  Array.join(
    [
      `// fuzzBlock({ seed: ${seed}, mode: "${mode}" }) · ${profile}`,
      ...nodeLines({ node: document, depth: 0, slots }),
    ],
    "\n",
  );
