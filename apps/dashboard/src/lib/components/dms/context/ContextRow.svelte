<script module lang="ts">
  const TITLE_CLASS = "line-clamp-2 min-w-0 flex-1 text-[13px] leading-5 [overflow-wrap:anywhere]";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { MACHINE_TITLE_TONE, MachineText } from "$lib/components/circleChat/primitives";

  interface Props {
    href: string;
    title: string;
    machine?: boolean;
    leading?: Snippet;
    line?: Snippet;
    trailing?: Snippet;
  }

  const { href, title, machine = false, leading, line, trailing }: Props = $props();
</script>

<a
  {href}
  class="-mx-2 flex min-h-9 flex-col justify-center rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  data-dm-context-row=""
>
  <span class="flex min-w-0 items-start gap-1.5">
    {#if leading}
      <span class="flex h-5 w-4 shrink-0 items-center justify-center" data-dm-context-row-lead="">
        {@render leading()}
      </span>
    {/if}

    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="flex min-w-0 items-start gap-1.5">
        {#if machine}
          <MachineText wrap class={cn(TITLE_CLASS, MACHINE_TITLE_TONE)}>{title}</MachineText>
        {:else}
          <span class={cn(TITLE_CLASS, "text-foreground")}>{title}</span>
        {/if}

        {#if trailing}
          <span
            class="flex h-5 shrink-0 items-center text-[11px] tabular-nums text-muted-foreground"
          >
            {@render trailing()}
          </span>
        {/if}
      </span>

      {#if line}
        <span
          class="min-w-0 truncate text-xs leading-4 text-muted-foreground"
          data-dm-context-row-line=""
        >
          {@render line()}
        </span>
      {/if}
    </span>
  </span>
</a>
