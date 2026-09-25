<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Mcp } from "$lib/components/ui/settings/parts/mcp";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_user_mcp_page_title();
  });
</script>

<Mcp />
