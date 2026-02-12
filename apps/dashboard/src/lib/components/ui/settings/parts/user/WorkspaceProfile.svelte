<script lang="ts">
  import WorkspaceProfileForm from "./WorkspaceProfileForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));
</script>

<SettingPartContainer
  title="Workspace Profile"
  description="This is how others will see you in this Workspace."
>
  {#if meMemberQuery.current}
    <WorkspaceProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
