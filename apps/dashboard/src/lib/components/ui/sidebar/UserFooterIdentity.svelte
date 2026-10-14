<script lang="ts">
  import type { DisplayedStatus } from "@reintersect/effect/schema";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { IdentityName } from "$lib/components/identity";
  import CustomStatus from "$lib/components/memberStatus/CustomStatus.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    memberId: string;
    user: {
      firstName?: string | null;
      lastName?: string | null;
      name?: string | null;
      image?: string | null;
      imageTransformedAt?: number | null;
    } | null;
    subtitle: string | null;
    status: DisplayedStatus | null;
  }

  const { memberId, user, subtitle, status }: Props = $props();
</script>

<AvatarWrapper
  sizes="32px"
  {memberId}
  {user}
  class="size-8 shrink-0"
  placeholderClass="text-xs"
  presence
/>
<div class="flex min-w-0 flex-col items-start justify-start">
  <p class="max-w-full truncate text-sm font-medium">
    <IdentityName name={user && userDisplayName(user)} />
  </p>
  {#if status}
    <CustomStatus
      {status}
      showText
      tooltip={false}
      emojiSizePx={12}
      class="max-w-full text-xs font-normal text-muted-foreground"
    />
  {:else if subtitle}
    <p class="max-w-full truncate text-xs font-normal text-muted-foreground">{subtitle}</p>
  {/if}
</div>
