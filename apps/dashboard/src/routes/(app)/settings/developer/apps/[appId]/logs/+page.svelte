<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { AppRuntimeLogs } from "$lib/components/ui/settings/parts/apps";
  import { useTitle } from "$lib/hooks";

  const { params }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = m.apps_page_title_logs();
  });
</script>

<AppRuntimeLogs appId={params.appId} />
