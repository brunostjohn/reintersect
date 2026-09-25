<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ApiKeys } from "$lib/components/ui/settings/parts/developer";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_user_api_keys_page_title();
  });
</script>

<ApiKeys />
