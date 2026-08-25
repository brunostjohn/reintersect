<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { FacehashAvatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    memberId?: string;
    user: {
      firstName?: string | null;
      lastName?: string | null;
      image?: string | null;
      name?: string | null;
    } | null;
  }

  const { placeholderClass, imageClass, class: className, memberId = "", user }: Props = $props();

  const name = $derived(userDisplayName(user, ""));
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
