<script lang="ts">
  import { Typers } from "@reintersect/ui";
  import { useZeroQuery } from "$lib/components/zero";
  import { typersMembers } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    typers?: string[];
    class?: string;
  }

  const { typers = [], class: className }: Props = $props();

  const membersQuery = useZeroQuery((auth) =>
    typersMembers(auth, { memberId: auth.memberId, orgId: auth.orgId, typers })
  );
</script>

{#if !membersQuery.isFetching && membersQuery.current}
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
