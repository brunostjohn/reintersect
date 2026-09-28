<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { FacehashAvatar } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    sizes: string;
    memberId?: string;
    user: {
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
  }: Props = $props();

  const name = $derived(userDisplayName(user, ""));
</script>

<FacehashAvatar
  id={memberId}
  {name}
  imageUrl={wrapApollo(user?.image)}
  srcset={buildAvatarSrcset({ image: user?.image, imageTransformedAt: user?.imageTransformedAt })}
  {sizes}
  loading={!user}
  class={className}
  {imageClass}
  {placeholderClass}
/>
