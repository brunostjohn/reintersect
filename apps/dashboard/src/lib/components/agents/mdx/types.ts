import type { StreamdownToken } from "svelte-streamdown/parser";

export interface MarkdownBlockChange {
  readonly index: number;
  readonly tokens: StreamdownToken[];
}

export interface MarkdownBlockPatch {
  readonly length: number;
  readonly changes: readonly MarkdownBlockChange[];
}

export interface MarkdownParseRequest {
  readonly content: string;
  readonly prime?: boolean;
}
