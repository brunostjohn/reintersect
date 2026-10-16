<script lang="ts">
  import type { FuzzedBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import type { Attachment } from "svelte/attachments";
  import type { StoryRowBand } from "./storyRowBand.ts";
  import FuzzStoryBlock from "./FuzzStoryBlock.svelte";
  import FuzzStoryRowScope from "./FuzzStoryRowScope.svelte";

  interface Props {
    block: FuzzedBlock;
    width: number;
    band: StoryRowBand;
  }

  const { block, width, band }: Props = $props();

  let live = $state(false);

  const track: Attachment<HTMLElement> = (element) =>
    band.observe(element, (next) => {
      live = next;
    });
</script>

<div class="pb-8" data-row-live={live} {@attach track}>
  <FuzzStoryRowScope {live}>
    <FuzzStoryBlock {block} {width} />
  </FuzzStoryRowScope>
</div>
