<script lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import ReintersectCard from "./ReintersectCard.svelte";

  interface Props {
    reintersect: ReintersectReferenceDetails;
    row?: unknown;
    segment?: unknown;
    complete?: boolean;
  }

  const { reintersect, row, segment, complete = true }: Props = $props();

  const SEGMENT_QUERY = "callRecap.transcriptSegment";

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "reintersect-story",
    context: { memberId: "member-ada", orgId: "story-org", userId: "user-ada" },
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      _args: unknown,
      queryName?: string,
    ) => ({
      get current() {
        return queryName === SEGMENT_QUERY ? segment : row;
      },
      get details() {
        return { type: complete ? "complete" : "unknown" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<div class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg">
  <ReintersectCard {reintersect} />
</div>
