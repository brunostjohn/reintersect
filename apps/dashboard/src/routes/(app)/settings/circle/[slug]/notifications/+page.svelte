<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsNotifications } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle Notifications | Settings | Reintersect";
  });
</script>

<CircleSettingsNotifications slug={data.slug} />
