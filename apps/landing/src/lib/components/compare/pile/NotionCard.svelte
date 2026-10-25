<script lang="ts">
  import NotionGlyph from "$lib/components/compare/NotionGlyph.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import { PEOPLE } from "$lib/story/fixtures";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { doc } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="doc" {index}>
  <div class="flex items-center gap-1.5 px-3 pt-2.5 text-[11px] text-muted-foreground">
    <NotionGlyph class="size-3.5" />
    <span class="truncate">{doc.path}</span>
  </div>
  <div class="px-3 pb-3 pt-2">
    <p class="text-[17px] font-bold leading-tight">{doc.title}</p>
    <p class="mt-1 text-[11px] text-muted-foreground">{doc.meta}</p>
    <p class="mt-2 text-[13px]">
      <span class="border-b-2 border-[#d9a72a]/70 bg-[#d9a72a]/15">{doc.line}</span>
    </p>
    <div class="mt-2 flex items-center gap-1.5 text-[12px]">
      <Avatar person={PEOPLE.leo} size={16} />
      <span class="font-semibold">{doc.commenter}</span>
      <span class="text-muted-foreground">{doc.comment}</span>
    </div>
  </div>
</PileCard>
