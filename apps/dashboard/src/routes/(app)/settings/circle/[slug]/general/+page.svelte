<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsGeneral } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle General | Settings | Reintersect";
  });
</script>

<CircleSettingsGeneral slug={data.slug} />
