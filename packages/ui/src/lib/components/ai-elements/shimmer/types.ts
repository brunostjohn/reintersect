import type { HTMLAttributes } from "svelte/elements";
import type { Snippet } from "svelte";

export type ShimmerPhase = "global" | "mount";

export type ShimmerProps = HTMLAttributes<HTMLElement> & {
  children: Snippet;
  as?: keyof HTMLElementTagNameMap;
  active?: boolean;
  phase?: ShimmerPhase;
};
