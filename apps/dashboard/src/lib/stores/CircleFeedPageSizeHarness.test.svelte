<script lang="ts">
  import { provideCircleFeedPageSize, useCircleFeedPageSize } from "./circleFeedPageSize";

  interface Props {
    label?: string;
  }

  const { label = "initial" }: Props = $props();

  provideCircleFeedPageSize();
  const pageSize = useCircleFeedPageSize();
</script>

<output aria-label={label}>{pageSize}</output>
