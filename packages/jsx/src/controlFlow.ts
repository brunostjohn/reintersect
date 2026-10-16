import type { ForProps, ReintersectElement, ReintersectTruthy, ShowProps } from "./types";
import { createFragmentElement } from "./ast";

/**
 * Chooses authoring content using JavaScript truthiness.
 *
 * @remarks `Show` is evaluated when the document renders and adds no node to the document.
 *
 * @example
 * ```tsx
 * <Show when={member} fallback="Anonymous">
 *   {(currentMember) => currentMember.displayName}
 * </Show>
 * ```
 */
export const Show = <Value>({ children, fallback, when }: ShowProps<Value>): ReintersectElement => {
  if (!when) return createFragmentElement(fallback);

  const content =
    typeof children === "function" ? children(when as ReintersectTruthy<Value>) : children;
  return createFragmentElement(content);
};

/**
 * Maps a readonly collection into transparent authoring content.
 *
 * @remarks `For` is evaluated when the document renders and adds no node to the document.
 *
 * @example
 * ```tsx
 * <For each={items} fallback="No items yet.">
 *   {(item) => <Paragraph>{item.label}</Paragraph>}
 * </For>
 * ```
 */
export const For = <Item>({ children, each, fallback }: ForProps<Item>): ReintersectElement =>
  createFragmentElement(each && each.length > 0 ? Array.from(each, children) : fallback);

export type { ForProps, ShowProps } from "./types";
