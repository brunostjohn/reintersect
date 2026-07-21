import type { EmojiProps, MentionProps } from "./types";
import { node } from "./component";

/**
 * Inserts a line break without ending the surrounding paragraph.
 *
 * ![A hard line break rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-hard-break.png)
 */
export const HardBreak = (props: Record<string, never> = {}) => node("hardBreak", props);

/**
 * Inserts an emoji by its canonical Reintersect name.
 *
 * ![An emoji rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-emoji.png)
 *
 * @example
 * ```tsx
 * <Emoji name="sparkles" />
 * ```
 */
export const Emoji = (props: EmojiProps) => node("emoji", props);

/**
 * References a person, circle, or conversation for trusted server-side enrichment.
 *
 * ![Person, circle, and conversation mentions rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-mention.png)
 *
 * @remarks Every mention may use `id`. Circle mentions may instead use an exact, case-sensitive
 * `slug`. Resolved replies always contain the circle's canonical ID.
 *
 * @example
 * ```tsx
 * <Mention type="person" id={memberId} />
 * <Mention type="circle" slug="all-hands" />
 * ```
 */
export const Mention = (props: MentionProps) => node("mention", props);
