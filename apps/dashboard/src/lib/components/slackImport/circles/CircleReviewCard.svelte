<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { CircleDraftGroup } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { channelLabel } from "$lib/components/slackImport/format";
  import { circleDisplayName } from "./circleDraftGroup";

  interface Props {
    draft: CirclesDraft;
    group: CircleDraftGroup;
  }

  const { draft, group }: Props = $props();

  const channels = $derived(draft.channelsFor(group.key));
  const memberCount = $derived(draft.memberCountFor(group.key));
  const description = $derived(draft.descriptionFor(group.key));
  const label = $derived(
    group.isGeneral ? m.slack_import_general_circle() : circleDisplayName(group),
  );
</script>

<article
  class="flex items-start gap-3 rounded-xl border border-border/70 px-3.5 py-3 sm:px-4"
  aria-label={label}
>
  <span
    class="flex size-10 shrink-0 items-center justify-center rounded-md border border-border/70 text-base"
    aria-hidden="true"
  >
    {group.emoji}
  </span>

  <div class="flex min-w-0 flex-1 flex-col gap-1">
    <div class="flex min-w-0 items-center gap-3">
      <span class="flex h-7 min-w-0 flex-1 items-center text-sm font-medium">
        <span class="truncate">{label}</span>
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
      <ul class="mt-1 flex flex-wrap gap-1.5">
        {#each channels as channel (channel.id)}
          <li
            class="inline-flex h-6 min-w-0 items-center gap-1 rounded-md border border-border/70 px-2 text-[12px] text-muted-foreground"
          >
            {#if channel.isPrivate}
              <Lock class="size-3 shrink-0" aria-hidden="true" />
            {/if}
            <span class="min-w-0 truncate">{channelLabel(channel.name)}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <span class="mt-1.5 flex shrink-0">
    <CircleCheck class="size-4 text-green-600 dark:text-green-400" aria-hidden="true" />
    <span class="sr-only">{m.slack_import_circle_review_done()}</span>
  </span>
</article>
