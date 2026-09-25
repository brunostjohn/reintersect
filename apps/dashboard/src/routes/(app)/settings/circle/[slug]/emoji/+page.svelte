<script lang="ts">
  import type { PageProps } from "./$types";
  import { CircleSettingsEmoji } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Circle Emoji | Settings | Reintersect";
  });
</script>

<CircleSettingsEmoji slug={data.slug} />
