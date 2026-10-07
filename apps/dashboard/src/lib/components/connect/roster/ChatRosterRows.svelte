<script lang="ts">
  import type { ChatRosterMember } from "./types.ts";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { ROSTER_ROW_HEIGHT } from "./rosterPeers.ts";

  interface Props {
    rows: ReadonlyArray<ChatRosterMember>;
    total: number | undefined;
    label: string;
    onEndReached: () => void;
  }

  const { rows, total, label, onEndReached }: Props = $props();

  const OVERSCAN = 8;
  const END_LOOKAHEAD_PX = ROSTER_ROW_HEIGHT * 12;

  let scroller = $state<HTMLDivElement>();

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = rows;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => ROSTER_ROW_HEIGHT,
      getItemKey: (index: number) => current[index]?.id ?? index,
      overscan: OVERSCAN,
    };
  });

  const pageNearEnd = (event: Event & { currentTarget: HTMLDivElement }) => {
    const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;

    if (scrollHeight - scrollTop - clientHeight > END_LOOKAHEAD_PX) return;

    onEndReached();
  };
</script>

<div
  bind:this={scroller}
  onscroll={pageNearEnd}
  class="max-h-[min(50vh,22rem)] overflow-y-auto overscroll-contain rounded-xl border border-muted-foreground/20"
>
  <ul aria-label={label} class="relative w-full" style:height="{virtualizer.totalSize}px">
    {#each virtualizer.items as item (item.key)}
      {@const member = rows[item.index]}
      {#if member !== undefined}
        <li
          class="absolute inset-x-0 flex items-center gap-3 px-4 sm:px-5"
          style:top="{item.start}px"
          style:height="{item.size}px"
          aria-setsize={total}
          aria-posinset={item.index + 1}
        >
          <ExternalPersonAvatar
            id={member.actorId ?? member.id}
            name={member.displayName}
            imageUrl={member.avatarUrl}
            sizes="28px"
            class="size-7"
          />
          <span class="min-w-0 truncate text-[13px] font-medium">{member.displayName}</span>
        </li>
      {/if}
    {/each}
  </ul>
</div>
