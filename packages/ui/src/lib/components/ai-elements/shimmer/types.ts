import type { HTMLAttributes } from "svelte/elements";
import type { Snippet } from "svelte";

export type ShimmerProps = HTMLAttributes<HTMLElement> & {
  children: Snippet;
  as?: keyof HTMLElementTagNameMap;
  active?: boolean;
};
