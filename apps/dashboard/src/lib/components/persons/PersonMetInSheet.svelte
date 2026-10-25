<script module lang="ts">
  const ROW_ESTIMATE_PX = 32;

  const OVERSCAN = 8;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { PersonEncounter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Sheet } from "@reintersect/ui";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option } from "effect";
  import PersonMetInRow from "./PersonMetInRow.svelte";

  interface Props {
    open?: boolean;
    name: string;
    encounters: ReadonlyArray<PersonEncounter>;
  }

  let { open = $bindable(false), name, encounters }: Props = $props();

  let scroller = $state<HTMLDivElement | null>(null);

  const indexByKey = $derived(
    new Map(Array.map(encounters, (encounter, index) => [encounter.key, index])),
  );

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = encounters;

    if (element === null) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => ROW_ESTIMATE_PX,
      getItemKey: (index: number) =>
        Option.match(Array.get(current, index), {
          onNone: () => index,
          onSome: ({ key }) => key,
        }),
      overscan: OVERSCAN,
      paddingEnd: 16,
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (key: string) => {
    const cached = attachments.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);
    attachments.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of [...attachments.keys()]) {
      if (!indexByKey.has(key)) attachments.delete(key);
    }
  });
</script>

<Sheet.Root bind:open>
  <Sheet.Content side="right" class="flex w-full flex-col gap-0 p-0 sm:max-w-md">
    <Sheet.Header class="shrink-0 border-b border-border/70 px-5 pt-5 pb-3 text-left">
      <Sheet.Title class="text-base">{m.people_card_met_in_title({ name })}</Sheet.Title>
      <Sheet.Description class="text-[13px] tabular-nums">
        {m.people_card_met_in_count({ count: encounters.length })}
      </Sheet.Description>
    </Sheet.Header>

    <div
      bind:this={scroller}
      class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pt-2"
    >
      <ol
        aria-label={m.people_card_met_in()}
        class="relative w-full"
        style:height="{virtualizer.totalSize}px"
      >
        {#each virtualizer.items as item (item.key)}
          {@const encounter = encounters[item.index]}
          {#if encounter !== undefined}
            <li
              class="absolute inset-x-0"
              style:top="{item.start}px"
              aria-setsize={encounters.length}
              aria-posinset={item.index + 1}
              {@attach measureFor(encounter.key)}
            >
              <PersonMetInRow {encounter} class="mx-0" />
            </li>
          {/if}
        {/each}
      </ol>
    </div>
  </Sheet.Content>
</Sheet.Root>
