<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import LinearGlyph from "$lib/components/integrations/LinearGlyph.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import { PEOPLE } from "$lib/story/fixtures";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const ACTIVITY_ICONS = { edit: "pencil", link: "link" } as const;

  const { ticket } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="ticket" {index}>
  <div class="flex items-center gap-2 px-3 pt-2.5 text-[12px] text-muted-foreground">
    <LinearGlyph class="size-3.5 shrink-0 text-[#8b8ef0]" />
    <span>{ticket.id}</span>
    <span class="ml-auto inline-flex items-center gap-1 text-[11px]">
      <Icon id="circle" size={11} />
      {ticket.state}
    </span>
  </div>
  <p class="px-3 pt-1 text-[14px] font-semibold leading-[1.35]">{ticket.title}</p>
  <p class="px-3 pt-1.5 text-[13px] leading-[1.45]">
    <span class="text-muted-foreground line-through">{ticket.struck}</span>
    {ticket.description}
  </p>
  <ul
    class="mx-3 mt-2 grid gap-0.5 border-t border-border/60 pt-2 text-[11px] text-muted-foreground"
  >
    {#each ticket.activity as entry (entry.id)}
      <li class="flex min-w-0 items-center gap-1.5">
        <Icon id={ACTIVITY_ICONS[entry.kind]} size={10} class="shrink-0" />
        <span class="truncate">{entry.text}</span>
        <span class="ml-auto shrink-0">{entry.time}</span>
      </li>
    {/each}
  </ul>
  <div class="flex min-w-0 items-start gap-1.5 px-3 pb-3 pt-2 text-[12px] leading-[1.4]">
    <Avatar person={PEOPLE.leo} size={16} class="shrink-0" />
    <p class="min-w-0">
      <span class="font-semibold">{ticket.commenter}</span>
      <span class="text-muted-foreground">{ticket.comment}</span>
    </p>
  </div>
</PileCard>
