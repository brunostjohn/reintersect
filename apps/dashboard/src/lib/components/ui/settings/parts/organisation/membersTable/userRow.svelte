<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { AvatarWrapper } from "$lib/components";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface User {
    firstName?: string | null;
    image?: string | null;
    lastName?: string | null;
    name?: string | null;
  }

  interface Props {
    firstName: string;
    lastName: string;
    id: string;
    user: User | null;
  }

  const { firstName, lastName, id, user }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
</script>

<div class="flex items-center gap-2">
  <AvatarWrapper sizes="24px" memberId={id} user={user ?? null} class="size-6" />
  <p class="text-sm font-medium">
    {#if !isMe}
      {profileName({ firstName, lastName })}
    {:else}
      {m.common_labels_you()}
    {/if}
  </p>
</div>
