<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import SlackImportSettingsEntry from "$lib/components/slackImport/settings/SlackImportSettingsEntry.svelte";
  import WorkspaceForm from "$lib/components/ui/settings/parts/organisation/WorkspaceForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const thisOrgQuery = useZeroQuery(() => queries.orgs.thisOrg());
</script>

<SettingPartContainer
  title={m.common_labels_workspace()}
  description={m.settings_workspace_profile_description()}
>
  {#if thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
  {/if}

  <SlackImportSettingsEntry />
</SettingPartContainer>
