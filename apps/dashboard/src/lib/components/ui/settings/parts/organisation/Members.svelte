<script lang="ts">
  import { MembersTable } from "$lib/components/ui/settings/parts/organisation/membersTable";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
</script>

<SettingPartContainer title="Members" description="Manage your workspace members.">
  <MembersTable />
</SettingPartContainer>
