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

  const { meeting } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="meeting" {index}>
  <div class="flex gap-2.5 px-3 py-2.5">
    <span class="w-1 shrink-0 self-stretch rounded-full bg-[#4285f4]"></span>
    <div class="min-w-0 flex-1">
      <p class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon id="calendar" size={11} />
        {meeting.from}
      </p>
      <p class="mt-0.5 text-[14px] font-semibold leading-5">{meeting.title}</p>
      <p class="text-[12px] text-muted-foreground">{meeting.when}</p>
      <p class="mt-1 text-[12px] text-foreground/80">{meeting.note}</p>
      <div class="mt-2 flex -space-x-1">
        {#each meeting.guests as guest (guest)}
          <Avatar person={PEOPLE[guest]} size={18} />
        {/each}
      </div>
    </div>
  </div>
</PileCard>
