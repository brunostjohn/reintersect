<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { CircleSettingsEmoji } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.settings_circle_emoji_page_title();
  });
</script>

<CircleSettingsEmoji slug={data.slug} />
