import type { QuoteProps } from "./quoteTypes";
import type {
  CodeBlockProps,
  HeadingProps,
  OrderedListProps,
  ReintersectChildrenProps,
  ReintersectRequiredChildrenProps,
  ReintersectStructuredChildrenProps,
} from "./types";
import { node } from "./component";

/**
 * Creates an explicit root for a Reintersect document.
 *
 * @remarks A document must contain at least one meaningful child. By default, freestanding inline
 * content is grouped into paragraphs and a root is inferred when this component is omitted. Pass
 * `{ strict: true }` to an SDK reply operation to require this root and explicit paragraphs.
 *
 * @example
 * ```tsx
 * <Document>Hello <Bold>world</Bold>.</Document>
 * ```
 */
export const Document = (props: ReintersectRequiredChildrenProps) => node("document", props);

/**
 * Creates an explicit paragraph and paragraph boundary.
 *
 * ![A paragraph rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-paragraph.png)
 *
 * @example
 * ```tsx
 * <Paragraph>A complete thought.</Paragraph>
 * ```
 */
export const Paragraph = (props: ReintersectChildrenProps) => node("paragraph", props);

/**
 * Indents its content as a quotation.
 *
 * ![A block quotation rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-blockquote.png)
 *
 * @remarks Freestanding inline content inside a blockquote is grouped into paragraphs unless strict
 * rendering is enabled.
 */
export const Blockquote = (props: ReintersectRequiredChildrenProps) => node("blockquote", props);

/**
 * Quotes text from a post, reply, video, call, call message, or call summary.
 *
 * @remarks A quote cannot contain another quote, a table, an image, or a file. Freestanding
 * inline content is grouped into paragraphs unless strict rendering is enabled.
 *
 * @example
 * ```tsx
 * <Quote
 *   source={{ kind: "post", id: postId }}
 *   anchor={{ exact: "Ship it", prefix: "", suffix: "", start: 0 }}
 * >
 *   Ship it
 * </Quote>
 * ```
 */
export const Quote = (props: QuoteProps) => node("quote", props);

/**
 * Creates a bulleted list containing only {@link ListItem} children.
 *
 * ![An unordered list rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-unordered-list.png)
 */
export const UnorderedList = (props: ReintersectStructuredChildrenProps) =>
  node("bulletList", props);

/**
 * Creates a numbered list containing only {@link ListItem} children.
 *
 * ![An ordered list rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-ordered-list.png)
 *
 * @remarks `start` defaults to `1` and must be a positive integer.
 */
export const OrderedList = (props: OrderedListProps) => node("orderedList", props);

/**
 * Creates an item inside an ordered or unordered list.
 *
 * ![A list item rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-list-item.png)
 *
 * @remarks Inline-first content is wrapped in the required leading paragraph. In strict mode, begin
 * every item with an explicit {@link Paragraph}.
 */
export const ListItem = (props: ReintersectRequiredChildrenProps) => node("listItem", props);

/**
 * Creates a level-one, level-two, or level-three heading.
 *
 * ![The supported heading levels rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-heading.png)
 *
 * @defaultValue `level` defaults to `1`.
 */
export const Heading = (props: HeadingProps) => node("heading", props);

/**
 * Creates a code block with an optional supported language.
 *
 * ![A code block rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-code-block.png)
 *
 * @remarks Children are plain text, finite numbers, arrays, and nullable conditional values. Marks
 * and other elements are rejected.
 *
 * @example
 * ```tsx
 * <CodeBlock language="typescript">{"const answer = 42;"}</CodeBlock>
 * ```
 */
export const CodeBlock = (props: CodeBlockProps) => node("codeBlock", props);

/**
 * Creates a thematic horizontal divider.
 *
 * ![A horizontal rule rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-horizontal-rule.png)
 */
export const HorizontalRule = (props: Record<string, never> = {}) => node("horizontalRule", props);
