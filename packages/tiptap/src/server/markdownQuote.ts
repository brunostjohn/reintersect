import { Either } from "effect";
import { decodeQuoteAttrs, Quote, quoteAttrsToHtml, quoteCaption } from "#isomorphic/index.ts";

export const MarkdownQuote = Quote().baseNodeCreate({
  renderHTML({ node }) {
    return [
      "blockquote",
      Either.match(decodeQuoteAttrs(node.attrs), {
        onLeft: (): Record<string, string> => ({ "data-quote": "" }),
        onRight: quoteAttrsToHtml,
      }),
      ["p", {}, quoteCaption(node.attrs)],
      ["div", { class: "rei-quote-body" }, 0],
    ];
  },
});
