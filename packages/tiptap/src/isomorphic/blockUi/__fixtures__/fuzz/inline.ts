import type { NodeType } from "@tiptap/pm/model";
import type { FuzzRun } from "./run.ts";
import type { FuzzNode, Placement } from "./types.ts";
import { Array, HashSet, Option, Order, Record } from "effect";
import { link } from "#isomorphic/blockUi/__fixtures__/build.ts";
import { BLOCK_UI_LIMITS, BLOCK_UI_TEXT_CAPS } from "#isomorphic/blockUi/limits.ts";
import { BLOCK_UI_MARKS, type BlockUiMarkName } from "#isomorphic/blockUi/names.ts";
import { blockUiSchema } from "#isomorphic/blockUi/schema.ts";
import { type CatalogEdge, edgesOf, MAX_DEPTH, NEVER_GENERATED } from "./catalog.ts";
import { inlineWeight } from "./weights.ts";

export interface Generated {
  readonly node: FuzzNode;
  readonly nodes: number;
}

export type GenerateChild = (type: NodeType, placement: Placement) => Option.Option<Generated>;

export interface InlineOptions {
  readonly run: FuzzRun;
  readonly type: NodeType;
  readonly placement: Placement;
  readonly child: Placement;
  readonly generate: GenerateChild;
}

interface InlineState {
  readonly match: NodeType["contentMatch"];
  readonly content: ReadonlyArray<FuzzNode>;
  readonly nodes: number;
  readonly written: number;
  readonly excluded: HashSet.HashSet<string>;
}

const SHORT_PARTS = /Title|Leading|Trailing|Fact|MetaItem|heading/u;

const TEXT_CAPS: { readonly [type: string]: number } = {
  uiHeaderTitle: BLOCK_UI_TEXT_CAPS.headerTitle,
  uiHeaderTrailing: BLOCK_UI_TEXT_CAPS.headerTrailing,
  uiItemTitle: BLOCK_UI_TEXT_CAPS.itemTitle,
  uiItemDescription: BLOCK_UI_TEXT_CAPS.itemDescription,
  uiItemTrailing: BLOCK_UI_TEXT_CAPS.itemTrailing,
  uiMetaItem: BLOCK_UI_TEXT_CAPS.metaItem,
  uiFact: BLOCK_UI_TEXT_CAPS.fact,
};

const VISIBLE_TEXT_NODES = HashSet.make(
  "uiHeaderTitle",
  "uiItemTitle",
  "uiFact",
  "uiMetaItem",
  "codeBlock",
);
const BLANK_INLINE_NODES = HashSet.make("text", "hardBreak");

const encoder = new TextEncoder();

export const utf8Bytes = (text: string) => encoder.encode(text).length;

const graphemeCap = ({ type, placement }: InlineOptions) =>
  type.name === "uiText" && placement.parent === "uiFooter"
    ? BLOCK_UI_TEXT_CAPS.footerText
    : Option.getOrElse(Record.get(TEXT_CAPS, type.name), () => BLOCK_UI_LIMITS.textPerNode);

const textCap = (options: InlineOptions) => {
  const { run, placement } = options;
  const blockCap = placement.prose?.left ?? BLOCK_UI_LIMITS.textPerNode;

  return Math.max(
    1,
    Math.min(blockCap, graphemeCap(options), run.textLeft, Math.floor(run.bytesLeft / 3)),
  );
};

const textTarget = (options: InlineOptions, cap: number) => {
  const { run, type } = options;

  if (!run.chaos) {
    return SHORT_PARTS.test(type.name) ? run.rng.int(4, 48) : run.rng.int(16, 200);
  }

  if (
    type.contentMatch.validEnd &&
    !HashSet.has(VISIBLE_TEXT_NODES, type.name) &&
    run.rng.chance(0.06)
  )
    return 0;
  if (run.profile === "long" || run.rng.chance(0.12)) return cap;

  return run.rng.int(1, Math.min(cap, 240));
};

const markRank = (name: string) => Object.keys(blockUiSchema().marks).indexOf(name);

const exclusiveCode = (run: FuzzRun, picked: ReadonlyArray<BlockUiMarkName>) =>
  Array.contains(picked, "code") && run.rng.chance(0.5)
    ? Array.of<BlockUiMarkName>("code")
    : Array.filter(picked, (name) => name !== "code");

const withoutStrikeLink = (run: FuzzRun, picked: ReadonlyArray<BlockUiMarkName>) => {
  if (!(Array.contains(picked, "strike") && Array.contains(picked, "link"))) return picked;

  const dropped = run.rng.pick(["strike", "link"] as const);

  return Array.filter(picked, (name) => name !== dropped);
};

const LINKED_TITLES: { readonly [type: string]: string } = {
  uiHeaderTitle: "uiHeader",
  uiItemTitle: "uiItem",
};

const isLinkedTitle = ({ type, placement }: InlineOptions) =>
  LINKED_TITLES[type.name] === placement.parent && placement.parentAttrs?.href !== undefined;

const linksAllowed = (options: InlineOptions) => !isLinkedTitle(options);

const unlinked = (options: InlineOptions, node: FuzzNode): FuzzNode =>
  isLinkedTitle(options) && node.type === "uiPerson" && node.attrs !== undefined
    ? { ...node, attrs: Record.remove(node.attrs, "href") }
    : node;

const marksFor = (options: InlineOptions) => {
  const { run, type } = options;
  const allowed = Array.filter(
    BLOCK_UI_MARKS,
    (name) =>
      type.allowsMarkType(blockUiSchema().marks[name]) &&
      (name !== "link" || linksAllowed(options)),
  );

  if (allowed.length === 0 || !run.rng.chance(run.chaos ? 0.4 : 0.12)) return undefined;

  const picked = withoutStrikeLink(
    run,
    exclusiveCode(run, run.rng.sample(allowed, run.rng.int(1, allowed.length))),
  );
  const ordered = Array.sortWith(picked, markRank, Order.number);

  return Array.isNonEmptyReadonlyArray(ordered)
    ? Array.map(ordered, (name) =>
        name === "link" ? link(run.text.url("linked")) : { type: name },
      )
    : undefined;
};

const textChunk = (options: InlineOptions, state: InlineState, length: number) => {
  const { run } = options;
  const spaced = !run.chaos && state.content.length > 0 && length > 1;
  const raw = run.chaos
    ? run.text.prose(length, "units")
    : run.text.sentence(spaced ? length - 1 : length, "units");
  const marks = marksFor(options);

  return {
    type: "text",
    text: spaced ? ` ${raw}` : raw,
    ...(marks === undefined ? {} : { marks }),
  };
};

const candidatesOf = (options: InlineOptions, state: InlineState, cap: number) =>
  Array.filter(edgesOf(state.match), ({ type }: CatalogEdge) => {
    if (HashSet.has(NEVER_GENERATED, type.name) || HashSet.has(state.excluded, type.name))
      return false;
    if (type.isText) return state.written < cap;
    if (type.name === "mention" && isLinkedTitle(options)) return false;

    return options.child.depth <= MAX_DEPTH && state.nodes < options.placement.allowance - 1;
  });

const step = (
  options: InlineOptions,
  cap: number,
  target: number,
  state: InlineState,
): InlineState => {
  const { run, child, generate } = options;
  const candidates = candidatesOf(options, state, cap);

  if (candidates.length === 0 || (state.match.validEnd && state.written >= target)) return state;

  const edge = run.rng.weighted(
    Array.map(
      candidates,
      (candidate) => [candidate, inlineWeight(candidate.type, run.chaos)] as const,
    ),
  );

  if (edge.type.isText) {
    const text = textChunk(options, state, Math.max(1, Math.min(target, cap) - state.written));

    return step(options, cap, target, {
      ...state,
      match: edge.next,
      content: [...state.content, text],
      written: state.written + text.text.length,
      excluded: HashSet.empty(),
    });
  }

  return Option.match(generate(edge.type, { ...child, allowance: 1 }), {
    onNone: () =>
      step(options, cap, target, {
        ...state,
        excluded: HashSet.add(state.excluded, edge.type.name),
      }),
    onSome: ({ node, nodes }) =>
      step(options, cap, target, {
        ...state,
        match: edge.next,
        content: [...state.content, unlinked(options, node)],
        nodes: state.nodes + nodes,
        excluded: HashSet.empty(),
      }),
  });
};

const showsSomething = (content: ReadonlyArray<FuzzNode>) =>
  Array.some(
    content,
    (node) => node.text !== undefined || !HashSet.has(BLANK_INLINE_NODES, node.type),
  );

const needsVisibleText = ({ type }: InlineOptions, content: ReadonlyArray<FuzzNode>) =>
  HashSet.has(VISIBLE_TEXT_NODES, type.name) && !showsSomething(content);

export const inlineContent = (options: InlineOptions) => {
  const { run, type, placement } = options;
  const cap = textCap(options);
  const done = step(options, cap, Math.min(cap, textTarget(options, cap)), {
    match: type.contentMatch,
    content: [],
    nodes: 0,
    written: 0,
    excluded: HashSet.empty(),
  });

  if (!done.match.validEnd || needsVisibleText(options, done.content)) return Option.none();

  const text = Array.join(
    Array.filterMap(done.content, (node) => Option.fromNullable(node.text)),
    "",
  );

  run.spendText(done.written);
  run.spendBytes(utf8Bytes(text) + 40 * done.content.length);

  if (placement.prose !== undefined)
    placement.prose.left = Math.max(0, placement.prose.left - done.written);

  return Option.some({ content: done.content, nodes: done.nodes });
};
