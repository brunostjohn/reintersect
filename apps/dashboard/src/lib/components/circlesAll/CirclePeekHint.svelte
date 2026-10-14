<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    teamId: string;
    circleName: string | null | undefined;
  }

  const { teamId, circleName }: Props = $props();

  const membershipsQuery = useZeroQuery(() => queries.circles.myCircles());
  const membership = $derived(membershipsQuery.current?.find((row) => row.teamId === teamId));
  const peeking = $derived(
    membership !== undefined &&
      membership.joinedAt == null &&
      membership.team?.visibility === "public",
  );
</script>

{#if peeking && circleName}
  <p class="text-xs text-muted-foreground" {...testIdProps("circlePeekHint")}>
    {m.circles_peek_hint({ circle: circleName })}
  </p>
{/if}
