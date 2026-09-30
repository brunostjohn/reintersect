import type { JSONContent } from "@tiptap/core";
import {
  makeCallQuoteNode,
  QuoteAttrsSchema,
  QuoteCallSourceSchema,
  quoteNode,
} from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Option, Schema } from "effect";

const QUOTE_HANDOFF_KEY_PREFIX = "reintersect::quoteHandoff::";

export const QUOTE_HANDOFF_EVENT = "reintersect:quote-handoff";

export type CallQuoteDraft = Parameters<typeof makeCallQuoteNode>[0];

const CallQuoteHandoffSchema = Schema.Struct({
  source: QuoteCallSourceSchema,
  turns: Schema.NonEmptyArray(Schema.Struct({ name: Schema.String, text: Schema.String })),
});

const QuoteNodeHandoffSchema = Schema.Struct({
  node: Schema.Struct({
    attrs: QuoteAttrsSchema,
    content: Schema.NonEmptyArray(JsonContentSchema),
  }),
});

const QuoteHandoffSchema = Schema.parseJson(
  Schema.Union(CallQuoteHandoffSchema, QuoteNodeHandoffSchema),
);

type QuoteHandoff = typeof QuoteHandoffSchema.Type;

const decodeHandoff = Schema.decodeUnknownOption(QuoteHandoffSchema);

const encodeHandoff = Schema.encodeUnknownSync(QuoteHandoffSchema);

const handoffKey = (postId: string) => `${QUOTE_HANDOFF_KEY_PREFIX}${postId}`;

interface HandOverCallQuoteOptions {
  readonly postId: string;
  readonly draft: CallQuoteDraft;
}

interface HandOverQuoteNodeOptions {
  readonly postId: string;
  readonly node: JSONContent;
}

const store = (postId: string, handoff: unknown) => {
  try {
    sessionStorage.setItem(handoffKey(postId), encodeHandoff(handoff));
  } catch {
    return false;
  }

  window.dispatchEvent(new window.CustomEvent(QUOTE_HANDOFF_EVENT, { detail: postId }));

  return true;
};

export const handOverCallQuote = ({ postId, draft }: HandOverCallQuoteOptions) =>
  store(postId, draft);

export const handOverQuoteNode = ({ postId, node }: HandOverQuoteNodeOptions) =>
  store(postId, { node: { attrs: node.attrs, content: node.content } });

const readHandoff = (postId: string) => {
  try {
    const raw = sessionStorage.getItem(handoffKey(postId));

    sessionStorage.removeItem(handoffKey(postId));
    return Option.fromNullable(raw);
  } catch {
    return Option.none();
  }
};

const toQuoteNode = (handoff: QuoteHandoff) =>
  "node" in handoff
    ? quoteNode({ ...handoff.node.attrs, content: handoff.node.content })
    : makeCallQuoteNode(handoff);

export const takeQuoteHandoff = (postId: string) =>
  readHandoff(postId).pipe(Option.flatMap(decodeHandoff), Option.map(toQuoteNode));
