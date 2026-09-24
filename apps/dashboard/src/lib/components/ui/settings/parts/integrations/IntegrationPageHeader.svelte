<script lang="ts">
  import type { Component, Snippet } from "svelte";
  import type { SVGAttributes } from "svelte/elements";

  type IntegrationTone = "live" | "neutral" | "failed";

  interface Props {
    icon: Component<SVGAttributes<SVGSVGElement>>;
    title: string;
    facts: string;
    tone: IntegrationTone;
    action?: Snippet;
  }

  const { icon, title, facts, tone, action }: Props = $props();

  const Icon = $derived(icon);
  const factsClass = $derived(tone === "failed" ? "text-destructive" : "text-muted-foreground");
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
  <span
    class="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
    aria-hidden="true"
  >
    <Icon class="size-5" />
  </span>
  <div class="min-w-0 flex-1 basis-56">
    <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{title}</h1>
    <p class="mt-1 truncate text-[13px] {factsClass}">{facts}</p>
  </div>
  {#if action}
    <div class="ml-auto shrink-0">{@render action()}</div>
  {/if}
</div>
