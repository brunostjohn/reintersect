<script lang="ts">
  import WorkspaceProfileForm from "./WorkspaceProfileForm.svelte";
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));
</script>

<SettingPartContainer title="Workspace Profile" description="This is how others will see you in this Workspace.">
  {#if meMemberQuery.current}
    <WorkspaceProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
