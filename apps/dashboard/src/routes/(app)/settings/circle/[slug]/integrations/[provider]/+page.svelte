<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { integrationProviderLabel } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { CircleIntegrationPage } from "$lib/components/ui/settings/parts/circle";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasRedirect, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const extras = useMemoryExtrasRedirect(() => `/settings/circle/${data.slug}`);
  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: data.slug }));

  const providerLabel = $derived(integrationProviderLabel(data.provider));

  useTitle((titleStore) => {
    const circle =
      !circleQuery.stale && circleQuery.current?.slug === data.slug
        ? circleQuery.current
        : undefined;

    if (!circle) return;

    titleStore.title = m.settings_circle_integration_page_title({
      provider: providerLabel,
      circleName: circle.name,
    });
  });
</script>

{#if extras.current}
  <CircleIntegrationPage slug={data.slug} provider={data.provider} />
{/if}
