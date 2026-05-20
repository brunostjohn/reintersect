<script lang="ts">
  import { Profile } from "$lib/components/ui/settings/parts/user";
  import SettingsIndex from "$lib/components/ui/settings/SettingsIndex.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Settings | Reintersect";
  });
</script>

<SettingsIndex />
<div class="hidden h-full lg:block">
  <Profile />
</div>
