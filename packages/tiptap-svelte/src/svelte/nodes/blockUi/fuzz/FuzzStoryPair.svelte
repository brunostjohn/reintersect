<script lang="ts">
  import type { FuzzedBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { cn } from "@reintersect/ui/utils";
  import FuzzStoryBlock from "./FuzzStoryBlock.svelte";
  import FuzzStoryRowScope from "./FuzzStoryRowScope.svelte";

  interface Props {
    block: FuzzedBlock;
    width: number;
    upgraded: boolean;
  }

  const { block, width, upgraded }: Props = $props();

  let staticHeight = $state(0);
  let liveHeight = $state(0);

  const matched = $derived(staticHeight === liveHeight);
</script>

<div class="flex flex-col gap-2" data-fuzz-pair={block.seed} data-height-match={matched}>
  <p
    class={cn(
      "m-0 font-mono text-[11px] leading-4",
      matched ? "text-muted-foreground" : "text-tone-danger",
    )}
  >
    {staticHeight}
    · {liveHeight}
  </p>
  <div class="flex items-start gap-6">
    <div bind:offsetHeight={staticHeight} data-pair-side="static">
      <FuzzStoryRowScope live={upgraded}>
        <FuzzStoryBlock {block} {width} />
      </FuzzStoryRowScope>
    </div>
    <div bind:offsetHeight={liveHeight} data-pair-side="live">
      <FuzzStoryRowScope live>
        <FuzzStoryBlock {block} {width} />
      </FuzzStoryRowScope>
    </div>
  </div>
</div>
