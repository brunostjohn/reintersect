<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    sizes: string;
    memberId?: string;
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
  }: Props = $props();

  const personQuery = useZeroQuery(() =>
    user === undefined ? queries.people.person({ memberId }) : undefined,
  );
  const resolvedUser = $derived(user === undefined ? personQuery.current?.user : user);
  const name = $derived(userDisplayName(resolvedUser, ""));
  const loading = $derived(user === undefined && personQuery.current === undefined);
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
  {loading}
  class={className}
  {imageClass}
  {placeholderClass}
/>
