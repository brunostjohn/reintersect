<script lang="ts">
  import SettingPartContainer from "../ui/settings/SettingPartContainer.svelte";
  import type { EditModalChildProps } from "./editModalTypes";
  import { MembersTable } from "./membersTable";

  const { slug }: EditModalChildProps = $props();
</script>

<SettingPartContainer title="Members" description="Manage your circle's members." inModal>
  <MembersTable {slug} />
</SettingPartContainer>
