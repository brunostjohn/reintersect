<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { Typers } from "@reintersect/ui";
  import { Array, pipe } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    typers?: string[];
    class?: string;
  }

  const { typers = [], class: className }: Props = $props();

  const membersQuery = useZeroQuery(() => queries.people.typersMembers({ typers }));
</script>

{#if membersQuery.current}
  <Typers
    members={pipe(
      membersQuery.current,
      Array.filter(({ user }) => !!user),
      Array.map(({ user: { image, firstName, lastName } = {}, id }) => ({
        firstName,
        lastName,
        id,
        image: wrapApollo(image),
      }))
    )}
    class={className}
  />
{/if}
