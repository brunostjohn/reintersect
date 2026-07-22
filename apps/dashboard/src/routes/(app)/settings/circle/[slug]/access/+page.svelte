<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsAccess } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle Access | Settings | Reintersect";
  });
</script>

<CircleSettingsAccess slug={data.slug} />
