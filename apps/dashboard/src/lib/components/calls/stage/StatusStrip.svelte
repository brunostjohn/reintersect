<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { CallMeta } from "$lib/components/calls/types";
  import { cn } from "@reintersect/ui/utils";
  import { formatElapsed } from "./callTime";

  interface Props {
    meta: CallMeta;
    joinedAtMs: number | null;
    holdAttachment?: Attachment<HTMLElement>;
    showTitle?: boolean;
    titleClass?: string;
    leading?: Snippet;
    trailing?: Snippet;
    class?: string;
  }

  const {
    meta,
    joinedAtMs,
    holdAttachment,
    showTitle = true,
    titleClass,
    leading,
    trailing,
    class: className,
  }: Props = $props();

  let nowMs = $state(Date.now());

  $effect(() => {
    if (joinedAtMs === null) return;

    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const elapsed = $derived(joinedAtMs === null ? null : formatElapsed(nowMs - joinedAtMs));
  const titleCentred = $derived(Boolean(leading) === Boolean(trailing));
</script>

<div class={cn("@container/strip w-full min-w-0", className)}>
  <div
    class="flex min-w-0 flex-col items-center gap-2 text-center text-[13px] leading-5 text-foreground @xl/strip:min-h-7 @xl/strip:flex-row @xl/strip:justify-between @xl/strip:gap-6 @xl/strip:text-left [&>:only-child]:mx-auto"
  >
    {@render leading?.()}

    {#if showTitle}
      <div
        class={cn(
          "flex min-w-0 max-w-full items-center gap-2 @xl/strip:py-1",
          titleCentred && "@xl/strip:text-center",
          holdAttachment &&
            "relative select-none [-webkit-touch-callout:none] after:absolute after:-inset-2",
          titleClass,
        )}
        data-join-key="status"
        {@attach holdAttachment}
      >
        {#if meta.circleEmoji}
          <span aria-hidden="true">{meta.circleEmoji}</span>
        {/if}

        <span class="flex min-w-0 flex-col">
          <span class="line-clamp-2 font-medium [text-wrap:balance] @xl/strip:line-clamp-1">
            {meta.conversationTitle}
          </span>
          {#if meta.subtitle}
            <span class="line-clamp-1 text-xs leading-4 text-muted-foreground"
              >{meta.subtitle}</span
            >
          {/if}
        </span>

        {#if elapsed !== null}
          <span class="shrink-0 text-muted-foreground tabular-nums">{elapsed}</span>
        {/if}
      </div>
    {/if}

    {@render trailing?.()}
  </div>
</div>
