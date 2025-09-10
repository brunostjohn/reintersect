<script lang="ts">
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import WorkspaceForm from "./WorkspaceForm.svelte";
  import { useSession } from "$lib/hooks";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisOrg } from "@reintersect/backend/zeroSchema";

  const session = useSession();
  const thisOrgQuery = useZeroQuery(() =>
    thisOrg({
      memberId: $session.data?.member?.id,
      orgId: $session.data?.session?.activeOrganizationId ?? "",
    })
  );
</script>

<SettingPartContainer title="Workspace" description="Manage your workspace details.">
  {#if !thisOrgQuery.isFetching && thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
  {/if}
</SettingPartContainer>
