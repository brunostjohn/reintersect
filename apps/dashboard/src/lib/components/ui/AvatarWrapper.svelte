<script lang="ts">
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
    memberId?: string;
    user?: { firstName?: string | null; lastName?: string | null; image?: string | null } | null;
  }

  const { placeholderClass, imageClass, class: className, memberId = "", user }: Props = $props();

  const personQuery = useZeroQuery(() =>
    user === undefined ? queries.people.person({ memberId }) : undefined,
  );
  const resolvedUser = $derived(user === undefined ? personQuery.current?.user : user);
  const name = $derived(
    [resolvedUser?.firstName, resolvedUser?.lastName].filter(Boolean).join(" "),
  );
  const loading = $derived(user === undefined && personQuery.current === undefined);
</script>

<FacehashAvatar
  id={memberId}
  {name}
  imageUrl={wrapApollo(resolvedUser?.image)}
  {loading}
  class={className}
  {imageClass}
  {placeholderClass}
/>
