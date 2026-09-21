<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { useCircleFeedPrefetch } from "./useCircleFeedPrefetch.svelte";

  interface Props {
    onVisit: (visit: ReturnType<typeof provideCircleActivityVisit>) => void;
  }

  const { onVisit }: Props = $props();

  setIsPhoneContext();
  provideCircleFeedPageSize();
  const visit = provideCircleActivityVisit();
  untrack(() => onVisit(visit));
  useCircleFeedPrefetch({
    getTarget: () => ({ circleSlug: "circle-a", teamId: "team-a" }),
    ttl: "2m",
  });
</script>
