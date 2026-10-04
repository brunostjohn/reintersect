import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

export interface QuoteTime {
  readonly label: string;
  readonly datetime: string;
}

export interface QuoteChromeProps {
  actions?: Snippet;
  bodyAttributes?: HTMLAttributes<HTMLDivElement>;
  children?: Snippet;
  metaAttributes?: HTMLAttributes<HTMLDivElement>;
}
