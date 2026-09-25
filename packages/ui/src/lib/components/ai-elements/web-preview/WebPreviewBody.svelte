<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { getWebPreviewContext } from "#lib/components/ai-elements/web-preview/web-preview-context.svelte.js";

  let {
    loading,
    src,
    class: className,
    ...restProps
  }: {
    loading?: import("svelte").Snippet;
    src?: string;
    class?: string;
    [key: string]: any;
  } = $props();

  let context = getWebPreviewContext();

  let finalSrc = $derived.by(() => (src ?? context.url) || undefined);
</script>

<div class="flex-1">
  <iframe
    class={cn("size-full", className)}
    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
    src={finalSrc}
    title={m.ui_web_preview_title()}
    {...restProps}
  ></iframe>
  {#if loading}
    {@render loading()}
  {/if}
</div>
