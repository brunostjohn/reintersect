<script lang="ts">
  import { cn } from "#lib/utils.js";
  import {
    WebPreviewContext,
    setWebPreviewContext,
  } from "#lib/components/ai-elements/web-preview/web-preview-context.svelte.js";

  let {
    defaultUrl = "",
    onUrlChange,
    class: className,
    children,
    ...restProps
  }: {
    defaultUrl?: string;
    onUrlChange?: (url: string) => void;
    class?: string;
    children: import("svelte").Snippet;
    [key: string]: any;
  } = $props();

  // Create and set the context
  // svelte-ignore state_referenced_locally
  let context = new WebPreviewContext(defaultUrl, (url) => onUrlChange?.(url));
  setWebPreviewContext(context);
</script>

<div class={cn("bg-card flex size-full flex-col rounded-lg border", className)} {...restProps}>
  {@render children()}
</div>
