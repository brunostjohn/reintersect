import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom } from "#circleAgent/contextTypes";
import type {
  CompileReplyMarkdownOptions,
  CompileVisualReplyOptions,
  PendingAgentBlock,
  VisualReplyAudience,
  VisualTag,
} from "./types.ts";
import { documentNode } from "@reintersect/tiptap/isomorphic";
import { mapDocumentText } from "@reintersect/tiptap/server";
import { Array, Data, Effect, Match, Option } from "effect";
import { pendingBlockOf } from "./blocks.ts";
import { blockDraft } from "./blockTrees.ts";
import { resolveCard } from "./cards.ts";
import { markdownBlocks } from "./prose.ts";
import { resolveQuote } from "./quotes.ts";
import { MAX_REPLY_BLOCKS, MAX_REPLY_CARDS, scanVisualTags, tagAttr } from "./tags.ts";

type Compiled = Data.TaggedEnum<{
  Nodes: { readonly nodes: ReadonlyArray<JSONContent> };
  Markdown: { readonly text: string };
}>;

const Compiled = Data.taggedEnum<Compiled>();

const PLACEHOLDER_ONLY = /^\u{E002}(\d+)\u{E003}$/u;

const STRAY_PLACEHOLDER = /\u{E002}\d+\u{E003}/gu;

const placeholder = (index: number) => `\u{E002}${index}\u{E003}`;

const readsAudience = ({ name }: VisualTag) => name === "Card" || name === "Quote";

interface CompileState {
  readonly cards: number;
  readonly blocks: number;
  readonly compiled: ReadonlyArray<Compiled>;
  readonly pending: ReadonlyArray<PendingAgentBlock>;
}

const INITIAL_STATE: CompileState = { cards: 0, blocks: 0, compiled: [], pending: [] };

interface TagStepOptions {
  readonly tag: VisualTag;
  readonly state: CompileState;
  readonly audience: Option.Option<VisualReplyAudience>;
  readonly organizationId: Option.Option<string>;
  readonly room: CircleAgentReplyRoom;
}

const withCompiled = (state: CompileState, compiled: Compiled) => ({
  ...state,
  compiled: Array.append(state.compiled, compiled),
});

const cardStep = Effect.fnUntraced(function* ({ tag, state, audience }: TagStepOptions) {
  const href = tagAttr(tag.attrs, "href");
  const target = Option.all({
    readers: Option.filter(audience, () => state.cards < MAX_REPLY_CARDS),
    url: href,
  });
  const card = yield* Effect.transposeMapOption(target, ({ readers, url }) =>
    resolveCard({ href: url, audience: readers }),
  );

  return Option.match(Option.flatten(card), {
    onNone: () =>
      withCompiled(state, Compiled.Markdown({ text: Option.getOrElse(href, () => "") })),
    onSome: (node) => ({
      ...withCompiled(state, Compiled.Nodes({ nodes: [node] })),
      cards: state.cards + 1,
    }),
  });
});

const quoteStep = Effect.fnUntraced(function* ({ tag, state, audience }: TagStepOptions) {
  const quote = yield* Effect.transposeMapOption(audience, (readers) =>
    resolveQuote({ attrs: tag.attrs, audience: readers }),
  );

  return withCompiled(
    state,
    Option.match(Option.flatten(quote), {
      onNone: () => Compiled.Markdown({ text: "" }),
      onSome: (node) => Compiled.Nodes({ nodes: [node] }),
    }),
  );
});

const blockStep = Effect.fnUntraced(function* ({
  tag,
  state,
  organizationId,
  room,
}: TagStepOptions) {
  const draft = blockDraft(tag, room);
  const placed = yield* Effect.transposeMapOption(
    Option.all({
      workspace: Option.filter(organizationId, () => state.blocks < MAX_REPLY_BLOCKS),
      shaped: draft,
    }),
    ({ workspace, shaped }) => pendingBlockOf({ draft: shaped, organizationId: workspace }),
  );

  return Option.match(Option.flatten(placed), {
    onNone: () =>
      withCompiled(
        state,
        Compiled.Nodes({
          nodes: Option.match(draft, { onNone: () => [], onSome: ({ fallback }) => fallback }),
        }),
      ),
    onSome: ({ node, pending }) => ({
      ...withCompiled(state, Compiled.Nodes({ nodes: [node] })),
      blocks: state.blocks + 1,
      pending: Array.append(state.pending, pending),
    }),
  });
});

const compileTag = Effect.fn("circleAgent.visualReply.compileTag")(function* (
  options: TagStepOptions,
) {
  return yield* Match.value(options.tag.name).pipe(
    Match.when("Card", () => cardStep(options)),
    Match.when("Quote", () => quoteStep(options)),
    Match.orElse(() => blockStep(options)),
  );
});

const markedMarkdown = (markdown: string, tags: ReadonlyArray<VisualTag>, state: CompileState) => {
  const marked = Array.reduce(
    Array.zip(tags, state.compiled),
    { cursor: 0, text: "" },
    ({ cursor, text }, [tag, compiled], index) => ({
      cursor: tag.index + tag.length,
      text: `${text}${markdown.slice(cursor, tag.index)}${Compiled.$match(compiled, {
        Nodes: () => `\n\n${placeholder(index)}\n\n`,
        Markdown: ({ text: replacement }) => replacement,
      })}`,
    }),
  );

  return `${marked.text}${markdown.slice(marked.cursor)}`;
};

const placeholderIndex = (node: JSONContent) =>
  Option.flatMap(
    Option.liftPredicate(
      node,
      (block) => block.type === "paragraph" && block.content?.length === 1,
    ),
    (paragraph) =>
      Option.map(
        Option.fromNullable(PLACEHOLDER_ONLY.exec((paragraph.content?.[0]?.text ?? "").trim())),
        ([, index]) => Number(index),
      ),
  );

const withoutStrayPlaceholders = (node: JSONContent) =>
  mapDocumentText({ document: node, transform: (text) => text.replace(STRAY_PLACEHOLDER, "") });

const substituted = (blocks: ReadonlyArray<JSONContent>, compiled: ReadonlyArray<Compiled>) =>
  Array.flatMap(blocks, (node) =>
    Option.match(placeholderIndex(node), {
      onNone: () => [withoutStrayPlaceholders(node)],
      onSome: (index) =>
        Option.match(Array.get(compiled, index), {
          onNone: () => [],
          onSome: Compiled.$match({ Nodes: ({ nodes }) => nodes, Markdown: () => [] }),
        }),
    }),
  );

export const compileReplyMarkdown = Effect.fn("circleAgent.visualReply.compileMarkdown")(
  function* ({ markdown, room, scope }: CompileReplyMarkdownOptions) {
    const tags = scanVisualTags(markdown);
    const audience = yield* Effect.if(Array.some(tags, readsAudience), {
      onTrue: () =>
        Effect.map(
          Effect.transposeMapOption(scope, (visual) => visual.audience),
          Option.flatten,
        ),
      onFalse: () => Effect.succeedNone,
    });
    const state = yield* Effect.reduce(tags, INITIAL_STATE, (current, tag) =>
      compileTag({
        tag,
        state: current,
        audience,
        organizationId: Option.map(scope, (visual) => visual.organizationId),
        room,
      }),
    );
    const blocks = yield* markdownBlocks(markedMarkdown(markdown, tags, state), room);

    yield* Effect.annotateCurrentSpan({
      "circle_agent.visual_tags": tags.length,
      "circle_agent.visual_cards": state.cards,
      "circle_agent.visual_blocks": state.blocks,
    });

    return {
      document: documentNode(substituted(blocks, state.compiled)),
      pendingBlocks: state.pending,
    };
  },
);

export const compileVisualReply = Effect.fn("circleAgent.visualReply.compile")(function* ({
  markdown,
  audience,
  roster,
  organizationId,
  usableEmoji = [],
  askerMemberId = "",
}: CompileVisualReplyOptions) {
  return yield* compileReplyMarkdown({
    markdown,
    room: { usableEmoji, roster, askerMemberId },
    scope: Option.some({ organizationId, audience: Effect.succeedSome(audience) }),
  });
});
