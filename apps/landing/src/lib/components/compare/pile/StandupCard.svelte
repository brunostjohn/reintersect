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

  const ANSWER_BARS = { yesterday: "#36c5f0", today: "#2eb67d", blockers: "#e01e5a" } as const;

  const { standup } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="standup" {index}>
  <div class="flex gap-2 px-3 py-2.5">
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#3a2c10] text-[#f2c14e]"
    >
      <Icon id="list-todo" size={15} />
    </span>
    <div class="min-w-0 flex-1">
      <div class="flex items-center gap-1.5">
        <p class="text-[13px] font-bold leading-4">{standup.name}</p>
        <span
          class="rounded-sm bg-muted px-1 text-[9px] font-semibold leading-4 text-muted-foreground"
          >{standup.badge}</span
        >
        <p class="text-[11px] leading-none text-muted-foreground">{standup.time}</p>
      </div>
      <p class="mt-0.5 flex items-center gap-1.5 text-[13px] leading-[1.4]">
        <Avatar person={PEOPLE.maya} size={16} class="compare-slack-avatar" />
        <span class="min-w-0"
          ><span class="font-semibold">{standup.poster}</span>
          <span class="text-muted-foreground">{standup.posted}</span></span
        >
      </p>
      <div class="mt-2 grid gap-2">
        {#each standup.answers as answer (answer.id)}
          <div class="border-l-[3px] pl-2" style:border-color={ANSWER_BARS[answer.id]}>
            <p class="text-[12px] font-semibold leading-4">{answer.question}</p>
            <p class="text-[12px] leading-[1.4] text-foreground/80">{answer.answer}</p>
          </div>
        {/each}
      </div>
    </div>
  </div>
</PileCard>
