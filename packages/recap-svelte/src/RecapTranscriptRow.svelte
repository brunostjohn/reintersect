<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapPerson, RecapTranscriptSegment } from "./types";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import "./recapRing.css";
  import RecapAvatar from "./RecapAvatar.svelte";
  import { startsRecapTurn } from "./recapModel";

  interface Props {
    segment: RecapTranscriptSegment;
    previous: RecapTranscriptSegment | null | undefined;
    person: RecapPerson | undefined;
    highlighted?: boolean;
    speaker?: Snippet<[string]>;
  }

  const { segment, previous, person, highlighted = false, speaker }: Props = $props();

  const turnStart = $derived(startsRecapTurn(segment, previous));
  const name = $derived(person?.name ?? m.calls_recap_someone());
</script>

<div
  data-turn={turnStart || undefined}
  data-navigation-target={highlighted || undefined}
  class={turnStart ? "pt-3.5" : undefined}
>
  <div data-permalink-ring class="line">
    {#if turnStart}
      <RecapAvatar
        id={person?.memberId ?? segment.participantId}
        {name}
        imageUrl={person?.image ?? null}
        srcset={person?.imageSrcset}
        sizes="24px"
        class="mt-0.5 size-6 shrink-0"
      />
    {:else}
      <span class="spacer" aria-hidden="true"></span>
    {/if}
    <div class="body">
      {#if turnStart}
        <p class="head">
          {#if speaker}
            {@render speaker(name)}
          {:else}
            <span class="name">{name}</span>
          {/if}
          <span class="time">{formatCallTimestamp(segment.startMs)}</span>
        </p>
      {/if}
      <p data-seg={segment.seq} class="text">{segment.text}</p>
    </div>
  </div>
</div>

<style lang="postcss">
  .line {
    @apply flex gap-2.5 rounded-lg px-2 py-0.5;
  }

  .spacer {
    @apply w-6 shrink-0;
  }

  .body {
    @apply flex min-w-0 flex-col gap-0.5;
  }

  .head {
    @apply flex items-baseline gap-2;
  }

  .name {
    @apply truncate text-[13px] font-medium;
  }

  .time {
    @apply text-[11px] tabular-nums;
    color: hsl(var(--muted-foreground));
  }

  .text {
    @apply text-sm leading-6;
    text-wrap: pretty;
  }
</style>
