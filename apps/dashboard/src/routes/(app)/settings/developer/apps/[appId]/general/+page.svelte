<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { AppGeneral } from "$lib/components/ui/settings/parts/apps";
  import { useTitle } from "$lib/hooks";

  const { params }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.apps_page_title_general();
  });
</script>

<AppGeneral appId={params.appId} />
