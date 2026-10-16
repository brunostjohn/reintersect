<script lang="ts">
  import type CircleAlert from "@lucide/svelte/icons/circle-alert";
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";

  interface Props {
    icon: typeof CircleAlert;
    title: string;
    body: string;
    tone?: "neutral" | "warning";
    alert?: boolean;
    children?: Snippet;
  }

  const { icon: Icon, title, body, tone = "neutral", alert = false, children }: Props = $props();
</script>

<section class="flex flex-col items-start gap-5" role={alert ? "alert" : undefined}>
  <div
    class={cn(
      "flex size-10 items-center justify-center rounded-xl border bg-muted/50",
      tone === "warning" ? "text-warning" : "text-muted-foreground",
    )}
  >
    <Icon class="size-5" aria-hidden="true" />
  </div>
  <div class="flex flex-col gap-2">
    <h1 class="text-balance text-xl font-semibold tracking-tight">{title}</h1>
    <p class="max-w-prose text-pretty text-sm text-muted-foreground">{body}</p>
  </div>
  {#if children}
    <div class="flex flex-wrap items-center gap-2">{@render children()}</div>
  {/if}
</section>
