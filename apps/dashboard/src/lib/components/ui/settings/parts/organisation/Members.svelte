<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { MembersTable } from "$lib/components/ui/settings/parts/organisation/membersTable";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
</script>

<SettingPartContainer
  wide
  title={m.common_labels_members()}
  description={m.settings_workspace_members_description()}
>
  <MembersTable />
</SettingPartContainer>
