<script lang="ts">
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import WorkspaceForm from "./WorkspaceForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";

  const thisOrgQuery = useZeroQuery((ctx) =>
    queries.orgs.thisOrg({ memberId: ctx.memberId, orgId: ctx.orgId })
  );
</script>

<SettingPartContainer title="Workspace" description="Manage your workspace details.">
  {#if thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
  {/if}
</SettingPartContainer>
