import type { Effect } from "effect";
import type { ReintersectChild, ReintersectElement } from "#types";

/**
 * Content a function component may return.
 *
 * @remarks Components render when the document renders. Promise results are awaited. Effect
 * results run only through the Effect entrypoint and fail elsewhere.
 */
export type ReintersectComponentResult =
  | ReintersectChild
  | PromiseLike<ReintersectChild>
  | Effect.Effect<ReintersectChild, unknown, unknown>;

/** A function component accepted by the Reintersect JSX runtime. */
export type ReintersectComponent<Props = Record<string, never>> = (
  props: Props,
) => ReintersectComponentResult;

export declare namespace JSX {
  type Element = ReintersectElement;
  type ElementType = (props: never) => ReintersectComponentResult;
  interface ElementChildrenAttribute {
    children: unknown;
  }
  // biome-ignore lint/complexity/noBannedTypes: JSX uses this empty interface as a compiler hook.
  type IntrinsicAttributes = {};
  // biome-ignore lint/complexity/noBannedTypes: An empty map statically rejects intrinsic elements.
  type IntrinsicElements = {};
}
