<script lang="ts">
  import type { CallDoIt, CallLiveItem, DoItStart } from "$lib/components/calls/types";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { RECAP_META, RECAP_ROW } from "@reintersect/recap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import DoItButton from "$lib/components/calls/echo/DoItButton.svelte";
  import { canDoItem, itemDoItEcho } from "$lib/components/calls/panel/context/itemModel";
  import MorphName from "./MorphName.svelte";

  interface Props {
    item: CallLiveItem;
    nameOf: (identity: string | null, fallback: string | null) => string | null;
    viewerMemberId: string | null;
    doIt: CallDoIt | null;
    doItBlocked: boolean;
    ondoit?: (item: CallLiveItem) => Promise<DoItStart>;
  }

  const { item, nameOf, viewerMemberId, doIt, doItBlocked, ondoit }: Props = $props();

  const kind = $derived(
    Match.value(item.kind).pipe(
      Match.when("agreement", () => m.calls_room_item_agreed()),
      Match.when("action", () => m.calls_room_item_action()),
      Match.when("ask", () => m.calls_room_item_ask()),
      Match.when("note", () => m.calls_room_item_note()),
      Match.exhaustive,
    ),
  );
  const person = $derived(
    Match.value(item.kind).pipe(
      Match.when("action", () => nameOf(item.ownerIdentity, item.ownerName)),
      Match.when("note", () => null),
      Match.orElse(() => nameOf(item.speakerIdentity, item.speakerName)),
    ),
  );
  const doable = $derived(ondoit !== undefined && canDoItem({ item, viewerMemberId }));
</script>

<li
  class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6")}
  data-recorder-item={item.kind}
  in:reveal
>
  <p class="[overflow-wrap:anywhere] [text-wrap:pretty]">{item.text}</p>

  <p class={RECAP_META}>
    <span>{kind}</span>
    {#if item.kind === "note" && item.addresseeName}
      <span aria-hidden="true">·</span>
      <span>{m.calls_room_item_note_for({ name: item.addresseeName })}</span>
    {:else if person}
      <span aria-hidden="true">·</span>
      <MorphName name={person} />
    {/if}
    <span aria-hidden="true">·</span>
    <span>{formatCallTimestamp(item.atMs)}</span>
  </p>

  {#if doable && ondoit}
    <div class="relative flex min-w-0">
      <DoItButton
        echo={itemDoItEcho(item)}
        {doIt}
        ondoit={() => ondoit(item)}
        blocked={doItBlocked}
        variant="inline"
      />
    </div>
  {/if}
</li>
