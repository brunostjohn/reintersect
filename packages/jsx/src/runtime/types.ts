import type { ReintersectChild, ReintersectElement } from "@/types";

/** A function component accepted by the Reintersect JSX runtime. */
export type ReintersectComponent<Props = Record<string, never>> = (
  props: Props,
) => ReintersectChild;

export declare namespace JSX {
  type Element = ReintersectElement;
  type ElementType = ReintersectComponent<never>;
  interface ElementChildrenAttribute {
    children: unknown;
  }
  // biome-ignore lint/complexity/noBannedTypes: JSX uses this empty interface as a compiler hook.
  type IntrinsicAttributes = {};
  // biome-ignore lint/complexity/noBannedTypes: An empty map statically rejects intrinsic elements.
  type IntrinsicElements = {};
}
