import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

export interface QuoteChromeProps {
  actions?: Snippet;
  bodyAttributes?: HTMLAttributes<HTMLDivElement>;
  children?: Snippet;
  metaAttributes?: HTMLAttributes<HTMLDivElement>;
}
