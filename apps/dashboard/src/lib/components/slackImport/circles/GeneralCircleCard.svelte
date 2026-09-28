<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { CircleDraftGroup } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import ChannelChip from "./ChannelChip.svelte";

  interface Props {
    draft: CirclesDraft;
    group: CircleDraftGroup;
  }

  const { draft, group }: Props = $props();

  const channels = $derived(draft.channelsFor(group.key));
  const memberCount = $derived(draft.memberCountFor(group.key));
  const description = $derived(draft.descriptionFor(group.key));
</script>

<article
  class="flex items-start gap-3 rounded-xl border border-border/70 px-3.5 py-3 sm:px-4"
  aria-label={m.slack_import_general_circle()}
>
  <span
    class="flex size-10 shrink-0 items-center justify-center rounded-md border border-border/70 text-base"
    aria-hidden="true"
  >
    {group.emoji}
  </span>

  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <div class="flex min-w-0 items-center gap-3">
      <span class="flex h-7 min-w-0 flex-1 items-center gap-1.5 text-sm font-medium">
        <span class="truncate">{m.slack_import_general_circle()}</span>
        <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="sr-only">{m.slack_import_general_always_included()}</span>
      </span>
      <span class="shrink-0 text-[13px] text-muted-foreground tabular-nums">
        {m.slack_import_count_people({ count: memberCount })}
      </span>
    </div>

    {#if description}
      <p class="line-clamp-2 text-pretty text-[13px] leading-5 text-muted-foreground">
        {description}
      </p>
    {/if}

    {#if channels.length > 0}
      <div class="mt-1 flex flex-wrap gap-1.5">
        {#each channels as channel (channel.id)}
          <ChannelChip {draft} {channel} />
        {/each}
      </div>
    {/if}

    <p class="mt-1 text-pretty text-[11px] leading-4 text-muted-foreground">
      {m.slack_import_general_note()}
    </p>
  </div>
</article>
