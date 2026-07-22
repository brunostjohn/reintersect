<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsOverview } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle | Settings | Reintersect";
  });
</script>

<CircleSettingsOverview slug={data.slug} />
