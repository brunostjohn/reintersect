<script lang="ts">
  import { profileName } from "@reintersect/effect/clientUtils";
  import { AvatarWrapper } from "$lib/components";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface Props {
    firstName: string;
    lastName: string;
    id: string;
  }

  const { firstName, lastName, id }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
</script>

<div class="flex items-center gap-2">
  <AvatarWrapper memberId={id} class="size-6" />
  <p class="text-sm font-medium">
    {#if !isMe}
      {profileName({ firstName, lastName })}
    {:else}
      You
    {/if}
  </p>
</div>
