<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { CircleSettingsNotifications } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.settings_circle_notifications_page_title();
  });
</script>

<CircleSettingsNotifications slug={data.slug} />
