<script lang="ts">
  import ProfileForm from "./ProfileForm.svelte";
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { meMember } from "@reintersect/backend/zeroSchema";

  const meMemberQuery = useZeroQuery((auth) => meMember(auth, { memberId: auth.memberId }));
</script>

<SettingPartContainer title="Profile" description="This is how others will see you in Reintersect.">
  {#if !meMemberQuery.isFetching && meMemberQuery.current}
    <ProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
