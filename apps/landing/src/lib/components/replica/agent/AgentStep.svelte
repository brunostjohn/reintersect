<script lang="ts">
  import type { StoryRunActivity } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { activityIcon, activityParts } from "$lib/components/replica/agent/activity";
  import Shimmer from "$lib/components/replica/base/Shimmer.svelte";
  import { easeOut, growRows } from "$lib/components/replica/machine/motion";

  interface Props {
    activity: StoryRunActivity;
    progress: number;
    rail: number;
    shimmer: boolean;
    elapsedMs: number;
  }

  const { activity, progress, rail, shimmer, elapsedMs }: Props = $props();

  const icon = $derived(activityIcon(activity));
  const parts = $derived(activityParts(activity.label));
</script>

<div class="grid" style:grid-template-rows={growRows(progress)}>
  <div class="min-h-0 overflow-hidden" style:opacity={easeOut(progress)}>
    <div class="relative text-muted-foreground" style:padding-bottom={`${easeOut(rail) * 12}px`}>
      {#if rail > 0}
        <span
          class="absolute bottom-0 start-2 top-5 w-px origin-top bg-muted-foreground/30"
          style:transform={`translateX(-50%) scaleY(${easeOut(rail)})`}
        ></span>
      {/if}

      <div class="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 text-sm leading-5">
        <span class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0">
          {#if icon}
            <Icon id={icon} size={16} class="size-4 shrink-0" />
          {:else}
            <Icon id="pencil" size={16} class="size-4 shrink-0" />
          {/if}
        </span>

        <span class="flex min-w-0 items-baseline gap-1.5 leading-5">
          <span class="line-clamp-2 min-w-0 break-words text-sm leading-5 tabular-nums">
            {#if shimmer}
              <Shimmer text={activity.label} {elapsedMs} />
            {:else if parts.subject}
              {parts.lead}
              <span class="font-mono text-[13px] text-foreground/90">{parts.subject}</span>.
            {:else}
              {parts.lead}
            {/if}
          </span>

          {#if activity.diff}
            <span class="font-mono text-[13px] tabular-nums text-emerald-400"
              >+{activity.diff.added}</span
            >
            <span class="font-mono text-[13px] tabular-nums text-red-400"
              >−{activity.diff.removed}</span
            >
          {/if}
        </span>
      </div>
    </div>
  </div>
</div>
