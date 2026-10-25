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

  const { review } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="review" {index}>
  <div class="flex items-start gap-2 px-3 pt-2.5">
    <Icon id="git-pull-request" size={14} class="mt-0.5 shrink-0 text-[#3fb950]" />
    <div class="min-w-0">
      <p class="text-[13px] font-semibold leading-[1.35]">
        {review.title} <span class="font-normal text-muted-foreground">{review.number}</span>
      </p>
      <p class="truncate text-[11px] text-muted-foreground">{review.meta}</p>
    </div>
  </div>
  <div class="mx-3 my-2.5 rounded-md border border-[#f85149]/40 px-2.5 py-2">
    <div class="flex items-center gap-1.5 text-[12px]">
      <Avatar person={PEOPLE.sam} size={16} />
      <span class="font-semibold">{review.reviewer}</span>
      <span class="text-[#f85149]">{review.state}</span>
    </div>
    <p class="mt-1 text-[13px] leading-[1.4]">{review.comment}</p>
  </div>
</PileCard>
