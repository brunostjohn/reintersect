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
  }

  const { placeholderClass, imageClass, class: className, memberId = "" }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
  const name = $derived(
    [personQuery.current?.user?.firstName, personQuery.current?.user?.lastName]
      .filter(Boolean)
      .join(" "),
  );
</script>

<FacehashAvatar
  id={memberId}
  {name}
  imageUrl={wrapApollo(personQuery.current?.user?.image)}
  loading={personQuery.current === undefined}
  class={className}
  {imageClass}
  {placeholderClass}
/>
