<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Preferences } from "$lib/components/ui/settings/parts/user";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_user_preferences_page_title();
  });
</script>

<Preferences />
