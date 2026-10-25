<script lang="ts">
  import type { ChatViewProps } from "$lib/components/replica/types";
  import CallCard from "$lib/components/replica/calls/CallCard.svelte";
  import AgreedNudge from "$lib/components/replica/machine/AgreedNudge.svelte";
  import { growRows } from "$lib/components/replica/machine/motion";
  import CatchUpStrip from "./CatchUpStrip.svelte";
  import ChatRow from "./ChatRow.svelte";
  import Composer from "./Composer.svelte";
  import { focusStyles } from "./chatFocus";
  import DaySeparator from "./DaySeparator.svelte";
  import { tagOwners } from "./tagOwners";
  import WhyDrawer from "./WhyDrawer.svelte";

  const {
    entries,
    focus = null,
    catchUp = null,
    nudge = null,
    why = null,
    composer,
    compact,
    elapsedMs,
    viewer = "maya",
    handoff = null,
  }: ChatViewProps = $props();

  const rowIds = $derived(
    entries.flatMap((entry) =>
      entry.kind === "message" && entry.display.progress > 0 ? [entry.id] : [],
    ),
  );
  const dims = $derived(focusStyles(rowIds, focus));
  const owners = $derived(tagOwners(entries));
  const whyPhase = $derived.by(() => {
    if (!why) return null;

    const ownerId = owners.get(why.why.messageId);
    const owner = entries.find((entry) => entry.kind === "message" && entry.id === ownerId);

    return owner?.kind === "message" ? (owner.display.tag?.phase ?? null) : null;
  });
</script>

<section
  class={["relative isolate flex w-full flex-col", compact ? "flex-1" : "h-full min-h-0"]}
  data-circle-chat-view="chat"
>
  {#if catchUp}
    <CatchUpStrip display={catchUp} />
  {/if}

  <div
    class={["relative z-10 flex flex-1 flex-col justify-end", !compact && "min-h-0"]}
    style:clip-path={compact ? undefined : "inset(0 -100vw -100vh -100vw)"}
    data-chat-list=""
  >
    <div class="relative mx-auto w-full max-w-3xl">
      {#each entries as entry (entry.id)}
        {#if entry.kind === "day"}
          <DaySeparator label={entry.label} progress={entry.progress} />
        {:else if entry.kind === "call"}
          <CallCard display={entry.display} {compact} />
        {:else}
          <ChatRow
            message={entry.message}
            display={entry.display}
            {compact}
            {elapsedMs}
            {viewer}
            {handoff}
            showTag={owners.get(entry.id) === entry.id}
            why={why !== null && owners.get(why.why.messageId) === entry.id ? why : null}
            dimStyle={dims.get(entry.id)}
          />
        {/if}
      {/each}
    </div>
  </div>

  <div class="relative shrink-0" data-circle-chat-composer-overlay="">
    <div class="h-10" aria-hidden="true"></div>
    <div class="mx-auto w-full max-w-3xl">
      {#if nudge}
        {@const open = nudge.open ?? 1}
        <div
          class="grid"
          style:grid-template-rows={nudge.open === undefined ? growRows(nudge.progress) : `${open}fr`}
        >
          <div class={["min-h-0", (nudge.progress < 1 || open < 1) && "overflow-hidden"]}>
            <AgreedNudge display={nudge} {elapsedMs} />
          </div>
        </div>
      {/if}
      <Composer display={composer} {compact} />
    </div>
  </div>

  {#if compact && why && whyPhase}
    <WhyDrawer display={why} phase={whyPhase} />
  {/if}
</section>
