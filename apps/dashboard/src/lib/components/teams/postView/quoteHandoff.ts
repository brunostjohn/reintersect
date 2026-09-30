import type { JSONContent } from "@tiptap/core";
import { QuoteAttrsSchema, quoteNode } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Option, Schema } from "effect";

const QUOTE_HANDOFF_KEY_PREFIX = "reintersect::quoteHandoff::";

export const QUOTE_HANDOFF_EVENT = "reintersect:quote-handoff";

const QuoteHandoffSchema = Schema.parseJson(
  Schema.Struct({
    node: Schema.Struct({
      attrs: QuoteAttrsSchema,
      content: Schema.NonEmptyArray(JsonContentSchema),
    }),
  }),
);

const decodeHandoff = Schema.decodeUnknownOption(QuoteHandoffSchema);

const encodeHandoff = Schema.encodeUnknownSync(QuoteHandoffSchema);

const handoffKey = (postId: string) => `${QUOTE_HANDOFF_KEY_PREFIX}${postId}`;

interface HandOverQuoteNodeOptions {
  readonly postId: string;
  readonly node: JSONContent;
}

export const handOverQuoteNode = ({ postId, node }: HandOverQuoteNodeOptions) => {
  try {
    sessionStorage.setItem(
      handoffKey(postId),
      encodeHandoff({ node: { attrs: node.attrs, content: node.content } }),
    );
  } catch {
    return false;
  }

  window.dispatchEvent(new window.CustomEvent(QUOTE_HANDOFF_EVENT, { detail: postId }));

  return true;
};

const readHandoff = (postId: string) => {
  try {
    const raw = sessionStorage.getItem(handoffKey(postId));

    sessionStorage.removeItem(handoffKey(postId));
    return Option.fromNullable(raw);
  } catch {
    return Option.none();
  }
};

export const takeQuoteHandoff = (postId: string) =>
  readHandoff(postId).pipe(
    Option.flatMap(decodeHandoff),
    Option.map(({ node }) => quoteNode({ ...node.attrs, content: node.content })),
  );
