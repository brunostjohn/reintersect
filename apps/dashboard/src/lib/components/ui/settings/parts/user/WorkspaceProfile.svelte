<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { HiddenJoinOfferNotice } from "$lib/components/ui/settings/parts/organisation/domain";
  import WorkspaceProfileForm from "$lib/components/ui/settings/parts/user/WorkspaceProfileForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<SettingPartContainer
  title={m.settings_user_nav_workspace_profile()}
  description={m.settings_user_workspace_profile_description()}
>
  {#if meMemberQuery.error}
    <div class="space-y-3" role="alert">
      <p class="text-sm text-muted-foreground">{m.common_feedback_settings_load_failed()}</p>
      <Button variant="outline" onclick={() => meMemberQuery.refetch()}
        >{m.common_actions_retry()}</Button
      >
    </div>
  {:else if meMemberQuery.stale || meMemberQuery.loading}
    <div class="space-y-5" role="status" aria-busy="true" aria-label={m.common_status_loading()}>
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-10 w-full" />
    </div>
  {:else if meMemberQuery.notFound}
    <p class="text-sm text-muted-foreground" role="status">
      {m.common_feedback_settings_unavailable()}
    </p>
  {:else if meMemberQuery.current}
    <WorkspaceProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>

<HiddenJoinOfferNotice />
