import type { LinkProps, ReintersectRequiredChildrenProps } from "./types";
import { mark } from "./component";

/**
 * Applies bold emphasis to inline content.
 *
 * ![Bold text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-bold.png)
 */
export const Bold = (props: ReintersectRequiredChildrenProps) => mark("bold", props);

/**
 * Applies italic emphasis to inline content.
 *
 * ![Italic text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-italic.png)
 */
export const Italic = (props: ReintersectRequiredChildrenProps) => mark("italic", props);

/**
 * Draws a line through inline content.
 *
 * ![Struck-through text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-strike.png)
 */
export const Strike = (props: ReintersectRequiredChildrenProps) => mark("strike", props);

/**
 * Underlines inline content.
 *
 * ![Underlined text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-underline.png)
 */
export const Underline = (props: ReintersectRequiredChildrenProps) => mark("underline", props);

/**
 * Formats inline content as code.
 *
 * ![Inline code rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-code.png)
 *
 * @remarks Inline code cannot be combined with other marks.
 */
export const Code = (props: ReintersectRequiredChildrenProps) => mark("code", props);

/**
 * Links inline content to a safe HTTP, HTTPS, email, telephone, relative-path, query, or fragment
 * destination.
 *
 * ![A link rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-link.png)
 *
 * @remarks Unsafe protocols, protocol-relative URLs, backslashes, and control characters are
 * rejected before a request begins.
 */
export const Link = (props: LinkProps) => mark("link", props);
