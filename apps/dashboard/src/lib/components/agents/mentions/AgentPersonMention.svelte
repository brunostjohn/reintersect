<script lang="ts">
  import { InteractiveMention } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: id }));
  const person = $derived(personQuery.current);
</script>

<InteractiveMention {id} itemType="person" text={person?.user?.name ?? ""} />
