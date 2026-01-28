<script lang="ts">
  import { Typers } from "@reintersect/ui";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    typers?: string[];
    class?: string;
  }

  const { typers = [], class: className }: Props = $props();

  const membersQuery = useZeroQuery((ctx) =>
    queries.people.typersMembers({ memberId: ctx.memberId, orgId: ctx.orgId, typers })
  );
</script>

{#if membersQuery.current}
  <Typers
    members={membersQuery.current.map(({ user: { image, firstName, lastName }, id }) => ({
      firstName,
      lastName,
      id,
      image: wrapApollo(image),
    }))}
    class={className}
  />
{/if}
