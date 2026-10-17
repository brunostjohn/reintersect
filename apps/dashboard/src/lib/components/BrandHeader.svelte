<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import LogoOnly from "./LogoOnly.svelte";

  interface Props {
    class?: string;
    description?: string;
    descriptionClass?: string;
    title?: string | null;
    titleClass?: string;
    children?: Snippet;
  }

  const {
    class: className,
    description,
    descriptionClass = "text-center text-sm text-muted-foreground",
    title = m.sidebar_chrome_brand_name(),
    titleClass = "text-xl font-bold",
    children,
  }: Props = $props();
</script>

<div class={cn("flex flex-col items-center gap-2", className)}>
  <div class="flex items-center justify-center rounded-md">
    <LogoOnly class="h-10" />
  </div>
  {#if !title}
    <span class="sr-only">{m.sidebar_chrome_brand_name()}</span>
  {/if}

  {#if title}
    <h1 class={titleClass}>{title}</h1>
  {/if}

  {#if description}
    <div class={descriptionClass}>{description}</div>
  {/if}

  {@render children?.()}
</div>
