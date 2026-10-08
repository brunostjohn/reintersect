<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import ProfileForm from "$lib/components/ui/settings/parts/user/ProfileForm.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<SettingPartContainer
  title={m.common_labels_profile()}
  description={m.settings_user_profile_description()}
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
      <Skeleton class="size-16 rounded-full" />
      <Skeleton class="h-4 w-28" />
      <Skeleton class="h-10 w-full" />
      <Skeleton class="h-4 w-40" />
      <Skeleton class="h-10 w-full" />
    </div>
  {:else if meMemberQuery.notFound}
    <p class="text-sm text-muted-foreground" role="status">
      {m.common_feedback_settings_unavailable()}
    </p>
  {:else if meMemberQuery.current}
    <ProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
