<script lang="ts">
  import type { PageProps } from "./$types";
  import { queries } from "@reintersect/zero";
  import { CircleIntegrationsDirectory } from "$lib/components/ui/settings/parts/circle";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasRedirect, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const extras = useMemoryExtrasRedirect(() => `/settings/circle/${data.slug}`);
  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  useTitle((titleStore) => {
    const circle = circleQuery.current;

    if (!circle) return;

    titleStore.title = `Integrations | ${circle.name} | Settings | Reintersect`;
  });
</script>

{#if extras.current}
  <CircleIntegrationsDirectory slug={data.slug} />
{/if}
