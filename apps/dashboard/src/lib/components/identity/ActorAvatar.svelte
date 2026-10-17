<script lang="ts">
  import type { ActorIdentity } from "$lib/identity/actorIdentity";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { ReintersectMarkAvatar } from "@reintersect/ui";
  import OrgAvatarWrapper from "@reintersect/ui/components/OrgAvatarWrapper";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import AppStreamAvatar from "./AppStreamAvatar.svelte";

  interface Props {
    identity: ActorIdentity;
    sizes?: string;
    class?: string;
    presence?: boolean;
  }

  const { identity, sizes = "40px", class: className, presence = false }: Props = $props();
</script>

{#if identity.kind === "member"}
  <RowAvatar
    memberId={identity.avatarId}
    user={identity.user}
    {sizes}
    class={className}
    {presence}
  />
{:else if identity.kind === "external"}
  <ExternalPersonAvatar
    id={identity.avatarId}
    name={identity.name}
    imageUrl={identity.avatar.kind === "image" ? identity.avatar.url : null}
    {sizes}
    class={className}
  />
{:else if identity.kind === "imported" && identity.avatar.kind !== "image"}
  <RowAvatar
    memberId={identity.avatarId}
    user={{ name: identity.name }}
    {sizes}
    class={className}
  />
{:else if identity.kind === "app" && identity.appId !== null}
  <OrgAvatarWrapper
    src={identity.avatar.kind === "image" ? identity.avatar.url : null}
    srcset={identity.avatar.kind === "image" ? buildAvatarSrcset({ image: identity.avatar.url, imageTransformedAt: identity.avatar.imageTransformedAt }) : undefined}
    name={identity.name}
    orgId={identity.appId}
    {sizes}
    class={className}
  />
{:else if identity.kind === "app" || identity.kind === "imported"}
  <AppStreamAvatar avatar={identity.avatar} {sizes} class={className} />
{:else}
  <ReintersectMarkAvatar class={className} />
{/if}
