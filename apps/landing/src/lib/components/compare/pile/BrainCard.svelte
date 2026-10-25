<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import { PEOPLE } from "$lib/story/fixtures";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const SOURCE_ICONS = { doc: "file-text", chat: "message-square" } as const;

  const { brain } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="brain" {index}>
  <div class="grid gap-2.5 px-3 py-2.5">
    <div class="flex gap-2">
      <Avatar person={PEOPLE.leo} size={28} class="compare-slack-avatar" />
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <p class="text-[13px] font-bold leading-4">{brain.asker}</p>
          <p class="text-[11px] leading-none text-muted-foreground">{brain.askTime}</p>
        </div>
        <p class="text-[13px] leading-[1.4]">{brain.ask}</p>
      </div>
    </div>
    <div class="flex gap-2">
      <span
        class="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#1f3b33] text-[#7fd8b8]"
      >
        <Icon id="brain" size={15} />
      </span>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-1.5">
          <p class="whitespace-nowrap text-[13px] font-bold leading-4">{brain.name}</p>
          <span
            class="rounded-sm bg-muted px-1 text-[9px] font-semibold leading-4 text-muted-foreground"
            >{brain.badge}</span
          >
          <p class="text-[11px] leading-none text-muted-foreground">{brain.time}</p>
        </div>
        <p class="text-[13px] leading-[1.4]">{brain.answer}</p>
        <ul class="mt-1.5 grid gap-1.5 rounded-md border border-border/70 px-2 py-1.5 text-[11px]">
          {#each brain.sources as source (source.id)}
            <li class="min-w-0">
              <div class="flex min-w-0 items-center gap-1.5">
                <Icon
                  id={SOURCE_ICONS[source.kind]}
                  size={11}
                  class="shrink-0 text-muted-foreground"
                />
                <span class="min-w-0 truncate text-foreground/90">{source.label}</span>
                <span class="ml-auto shrink-0 tabular-nums text-muted-foreground"
                  >{source.match}</span
                >
              </div>
              <p class="pl-[17px] text-muted-foreground">“{source.quote}”</p>
            </li>
          {/each}
        </ul>
        <p class="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span class="size-1.5 shrink-0 rounded-full bg-[#3fb950]"></span>
          {brain.synced}
        </p>
      </div>
    </div>
  </div>
</PileCard>
