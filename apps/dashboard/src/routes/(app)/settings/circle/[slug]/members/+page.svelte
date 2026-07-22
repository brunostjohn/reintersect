<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsMembers } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle Members | Settings | Reintersect";
  });
</script>

<CircleSettingsMembers slug={data.slug} />
