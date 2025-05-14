<script lang="ts">
  import { MembersTable, membersTableColumns } from "./MembersTable";
  import SettingPartContainer from "../../SettingPartContainer.svelte";
</script>

<SettingPartContainer title="Members" description="Manage your workspace members.">
  <MembersTable columns={membersTableColumns} />
</SettingPartContainer>
