<script lang="ts">
  import type { EditModalChildProps } from "$lib/components/teams/editModalTypes";
  import { MembersTable } from "$lib/components/teams/membersTable";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";

  const { slug }: EditModalChildProps = $props();
</script>

<SettingPartContainer title="Members" description="Manage your circle's members." inModal>
  <MembersTable {slug} />
</SettingPartContainer>
