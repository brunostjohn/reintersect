<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Profile } from "$lib/components/ui/settings/parts/user";
  import SettingsIndex from "$lib/components/ui/settings/SettingsIndex.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_user_index_page_title();
  });
</script>

<SettingsIndex />
<div class="hidden h-full lg:block">
  <Profile />
</div>
