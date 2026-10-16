<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { DeveloperApps } from "$lib/components/ui/settings/parts/apps";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.apps_page_title();
  });
</script>

<DeveloperApps />
