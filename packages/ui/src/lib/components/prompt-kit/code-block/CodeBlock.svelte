<script lang="ts">
  import { cn } from "#lib/utils.js";
  import {
    CodeBlockClass,
    setCodeBlockContext,
    type CodeBlockSchema,
  } from "#lib/components/prompt-kit/code-block/code-block-context.svelte.js";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  let {
    class: className,
    children,
    ...restProps
  }: CodeBlockSchema & {
    class?: string;
    children: Snippet;
  } & HTMLAttributes<HTMLDivElement> = $props();

  let contextInstance = new CodeBlockClass();
  setCodeBlockContext(contextInstance);
</script>

<div
  class={cn(
		"not-prose flex w-full flex-col overflow-clip border",
		"border-border bg-card text-card-foreground rounded-xl",
		className
	)}
  {...restProps}
>
  {@render children()}
</div>
