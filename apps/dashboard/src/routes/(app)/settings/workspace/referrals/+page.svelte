<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ReferralsSettings } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_referrals_page_title();
  });
</script>

<ReferralsSettings />
