<script lang="ts">
  import type { MemberCardPerson, MemberProfileView } from "$lib/components/identity/types";
  import MemberProfileHeader from "$lib/components/identity/MemberProfileHeader.svelte";

  interface Props {
    partnerId: string;
    person: MemberCardPerson;
    profile: MemberProfileView | null;
  }

  const { partnerId, person, profile }: Props = $props();
</script>

<div
  class="overflow-hidden rounded-xl border border-border/70 bg-background"
  data-dm-profile-header={partnerId}
>
  <MemberProfileHeader memberId={partnerId} {person} {profile} />
</div>
