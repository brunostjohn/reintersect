<script lang="ts">
  import { FacehashAvatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    memberId?: string;
    user: { firstName?: string | null; lastName?: string | null; image?: string | null } | null;
  }

  const { placeholderClass, imageClass, class: className, memberId = "", user }: Props = $props();

  const name = $derived([user?.firstName, user?.lastName].filter(Boolean).join(" "));
</script>

<FacehashAvatar
  id={memberId}
  {name}
  imageUrl={wrapApollo(user?.image)}
  loading={false}
  class={className}
  {imageClass}
  {placeholderClass}
/>
