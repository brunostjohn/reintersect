<script lang="ts">
  import type CircleAlert from "@lucide/svelte/icons/circle-alert";
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";

  interface Props {
    icon: typeof CircleAlert;
    title: string;
    body: string;
    tone?: "neutral" | "warning";
    action?: Snippet;
  }

  const { icon: Icon, title, body, tone = "neutral", action }: Props = $props();
</script>

<section
  class={cn(
    "flex flex-wrap items-center gap-x-3 gap-y-3 rounded-xl border px-4 py-3 text-[13px] leading-snug @container",
    tone === "warning" ? "border-warning/30 bg-warning/5" : "border-muted-foreground/20 bg-muted/30",
  )}
>
  <span class="flex h-[1lh] shrink-0 items-center self-start">
    <Icon
      class={cn("size-4", tone === "warning" ? "text-warning" : "text-muted-foreground")}
      aria-hidden="true"
    />
  </span>
  <div class="min-w-0 flex-1 basis-56">
    <h2 class="font-medium">{title}</h2>
    <p class="mt-0.5 text-pretty text-muted-foreground">{body}</p>
  </div>
  {#if action}
    <div class="ml-7 shrink-0 @md:ml-0">{@render action()}</div>
  {/if}
</section>
