<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  interface Props {
    rowProps: ComponentProps<typeof TeamsCollapsible>;
  }

  const { rowProps }: Props = $props();

  setIsPhoneContext();
  provideCircleActivityVisit();
  provideCircleFeedPageSize();
</script>

<ul>
  <TeamsCollapsible {...rowProps} />
</ul>
