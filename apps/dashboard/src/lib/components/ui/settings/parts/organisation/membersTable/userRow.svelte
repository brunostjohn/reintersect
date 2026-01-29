<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

  interface Props {
    firstName: string;
    lastName: string;
    image?: string;
    id: string;
  }

  const { firstName, lastName, image, id }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
</script>

<div class="flex items-center gap-2">
  <Avatar.Root class="h-6 w-6">
    <Avatar.Fallback class="text-[0.5rem]"
      >{firstName?.charAt(0)?.toUpperCase()}{lastName?.charAt(0)?.toUpperCase()}</Avatar.Fallback
    >
    <Avatar.Image src={image} />
  </Avatar.Root>
  <p class="text-sm font-medium">
    {#if !isMe}
      {firstName} {lastName}
    {:else}
      You
    {/if}
  </p>
</div>
