<script lang="ts">
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import AppStreamAvatar from "./AppStreamAvatar.svelte";

  interface Props {
    identity: ActorIdentity;
    sizes?: string;
    class?: string;
  }

  const { identity, sizes = "40px", class: className }: Props = $props();
</script>

{#if identity.kind === "member"}
  <RowAvatar memberId={identity.avatarId} user={identity.user} {sizes} class={className} />
{:else if identity.kind === "imported" && identity.avatar.kind !== "image"}
  <RowAvatar
    memberId={identity.avatarId}
    user={{ name: identity.name }}
    {sizes}
    class={className}
  />
{:else}
  <AppStreamAvatar avatar={identity.avatar} class={className} />
{/if}
