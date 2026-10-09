import type { StreamdownProps } from "svelte-streamdown";
import type { StreamdownToken } from "svelte-streamdown/parser";

export type AgentMdxComponent = NonNullable<StreamdownProps["mdxComponents"]>[string];

export interface MarkdownBlockChange {
  readonly index: number;
  readonly tokens: StreamdownToken[];
}

export interface MarkdownBlockPatch {
  readonly length: number;
  readonly changes: readonly MarkdownBlockChange[];
}
