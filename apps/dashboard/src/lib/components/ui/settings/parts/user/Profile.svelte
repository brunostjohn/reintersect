<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
  {#if meMemberQuery.current}
    <ProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
