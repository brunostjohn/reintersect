<script module lang="ts">
  const TIMELINE_MOMENTS_TTL = "1m";
</script>

<script lang="ts">
  import type { SettledMomentBlock, TimelineMomentReads } from "./timelineMomentReads.svelte";
  import type { TimelineMomentBlock, TimelineMomentsRange } from "./types";
  import { queries } from "@reintersect/zero";
  import { onDestroy, untrack } from "svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { settleMomentBlock } from "./timelineMomentReads.svelte";

  interface Props {
    reads: TimelineMomentReads;
    block: TimelineMomentBlock;
    range: TimelineMomentsRange;
  }

  const { reads, block, range }: Props = $props();

  const query = useZeroQuery(
    () =>
      queries.stories.timelineMoments({
        storyIds: [...block.storyIds],
        from: range.from,
        to: range.to,
      }),
    { ttl: TIMELINE_MOMENTS_TTL },
  );

  const held: { last: SettledMomentBlock | undefined } = { last: undefined };
  const settled = $derived.by(() => {
    if (!query.stale && query.complete) {
      held.last = settleMomentBlock({
        last: held.last,
        rows: query.current,
        storyIds: block.storyIds,
      });
    }

    return held.last;
  });

  const read = {
    get settled() {
      return settled;
    },
  };

  onDestroy(untrack(() => reads.register(block.key, read)));
</script>
