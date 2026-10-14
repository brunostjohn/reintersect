<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { useZeroQuery } from "$lib/components/zero";
  import PresenceDot, { PRESENCE_CUTOUT_CLASS } from "$lib/presence/PresenceDot.svelte";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    sizes: string;
    memberId?: string;
    presence?: boolean;
    user?: {
      firstName?: string | null;
      lastName?: string | null;
      image?: string | null;
      imageTransformedAt?: number | null;
      name?: string | null;
    } | null;
  }

  const {
    placeholderClass,
    imageClass,
    class: className,
    sizes,
    memberId = "",
    user,
    presence = false,
  }: Props = $props();

  const personQuery = useZeroQuery(() =>
    user === undefined ? queries.people.person({ memberId }) : undefined,
  );
  const resolvedUser = $derived(user === undefined ? personQuery.current?.user : user);
  const name = $derived(userDisplayName(resolvedUser, ""));
</script>

<FacehashAvatar
  id={memberId}
  {name}
  imageUrl={wrapApollo(resolvedUser?.image)}
  srcset={buildAvatarSrcset({
    image: resolvedUser?.image,
    imageTransformedAt: resolvedUser?.imageTransformedAt,
  })}
  {sizes}
  loading={!resolvedUser}
  class={className}
  {imageClass}
  {placeholderClass}
  badge={presence ? presenceDot : undefined}
  faceClass={presence ? PRESENCE_CUTOUT_CLASS : undefined}
/>

{#snippet presenceDot()}
  <PresenceDot {memberId} />
{/snippet}
