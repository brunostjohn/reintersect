<script lang="ts">
  import type { PersonEncounter } from "./types";
  import Mic from "@lucide/svelte/icons/mic";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { useTimestamp } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    encounter: PersonEncounter;
    class?: string;
  }

  const { encounter, class: className }: Props = $props();

  const when = useTimestamp(() => ({
    time: new Date(encounter.at),
    live: false,
    format: "date",
  }));

  const Glyph = $derived(encounter.kind === "meeting" ? Phone : Mic);
  const title = $derived(
    encounter.title ??
      (encounter.kind === "meeting" ? m.people_card_meeting() : m.people_card_voice_memo()),
  );
  const rowClass = $derived(
    cn(
      "-mx-1.5 flex min-h-8 min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 text-[13px] leading-5",
      encounter.href !== null &&
        "transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      className,
    ),
  );
</script>

{#snippet body()}
  <span class="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
    <Glyph class="size-3.5" aria-hidden="true" />
  </span>
  <span class="min-w-0 flex-1 text-foreground [overflow-wrap:anywhere]">{title}</span>
  <span class="shrink-0 text-[11px] leading-4 tabular-nums text-muted-foreground">{when.time}</span>
{/snippet}

{#if encounter.href !== null}
  <a href={encounter.href} class={rowClass} data-person-met-in={encounter.kind}>
    {@render body()}
  </a>
{:else}
  <div class={rowClass} data-person-met-in={encounter.kind}>{@render body()}</div>
{/if}
