<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { WorkspaceDomainSettings } from "$lib/components/ui/settings/parts/organisation/domain";
  import WorkspaceForm from "$lib/components/ui/settings/parts/organisation/WorkspaceForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const thisOrgQuery = useZeroQuery(() => queries.orgs.thisOrg());
</script>

<SettingPartContainer
  title={m.common_labels_workspace()}
  description={m.settings_workspace_profile_description()}
>
  {#if thisOrgQuery.error}
    <div class="space-y-3" role="alert">
      <p class="text-sm text-muted-foreground">{m.common_feedback_settings_load_failed()}</p>
      <Button variant="outline" onclick={() => thisOrgQuery.refetch()}
        >{m.common_actions_retry()}</Button
      >
    </div>
  {:else if thisOrgQuery.stale || thisOrgQuery.loading}
    <div class="space-y-5" role="status" aria-busy="true" aria-label={m.common_status_loading()}>
      <Skeleton class="size-16 rounded-full" />
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-10 w-full" />
    </div>
  {:else if thisOrgQuery.notFound}
    <p class="text-sm text-muted-foreground" role="status">
      {m.common_feedback_settings_unavailable()}
    </p>
  {:else if thisOrgQuery.current}
    <WorkspaceForm thisOrg={thisOrgQuery.current} />
    <WorkspaceDomainSettings />
  {/if}
</SettingPartContainer>
