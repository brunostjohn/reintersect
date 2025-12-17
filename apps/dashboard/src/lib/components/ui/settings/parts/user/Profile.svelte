<script lang="ts">
  import ProfileForm from "./ProfileForm.svelte";
  import SettingPartContainer from "../../SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));
</script>

<SettingPartContainer title="Profile" description="This is how others will see you in Reintersect.">
  {#if meMemberQuery.current}
    <ProfileForm query={meMemberQuery.current} />
  {/if}
</SettingPartContainer>
