<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { DmChat } from "$lib/components/dms";
  import ActivityFace from "./ActivityFace.svelte";
  import { useActivityViewing } from "./activityViewing.svelte";
  import { useDmPartner } from "./dmPartner.svelte";

  interface Props {
    entry: ActivityEntry;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
  }

  const { entry, autofocus, focusRequest, slots }: Props = $props();

  const partner = useDmPartner(() => entry);
  useActivityViewing(() => ({ kind: "dm", partnerId: entry.subjectId }));

  let chat = $state<ReturnType<typeof DmChat>>();

  $effect(() => {
    if (focusRequest > 0) chat?.focusComposer();
  });
</script>

{#snippet header()}
  <div
    class="flex min-h-12 shrink-0 items-center gap-1 border-b border-border/70 bg-background py-2 pe-2 ps-3"
  >
    {@render slots.leading()}
    <div class="flex min-w-0 flex-1 items-center gap-2.5">
      {#if partner.current}
        <ActivityFace person={partner.current} class="size-7" />
      {/if}
      <div class="flex min-w-0 flex-1 flex-col">
        <p class="truncate text-sm font-semibold leading-5 text-foreground">
          {partner.current?.name ?? entry.title ?? m.activity_direct_message()}
        </p>
        {@render slots.reason()}
      </div>
    </div>
    {@render slots.actions()}
  </div>
{/snippet}

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="dm">
  <DmChat
    bind:this={chat}
    partnerId={entry.subjectId}
    {header}
    autofocus={untrack(() => autofocus)}
  />
</div>
