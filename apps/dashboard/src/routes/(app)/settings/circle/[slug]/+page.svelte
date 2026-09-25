<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { CircleSettingsOverview } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.settings_circle_overview_page_title();
  });
</script>

<CircleSettingsOverview slug={data.slug} />
