<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import PersonItem from "./PersonItem.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { myPeople, meMember } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";
  import PeopleEmptyState from "./PeopleEmptyState.svelte";

  const personQuery = useZeroQuery((auth) => myPeople(auth));
  const meMemberQuery = useZeroQuery((auth) => meMember(auth));

  const isAdmin = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"
  );
</script>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupLabel class="font-semibold uppercase">People</Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if personQuery.current}
        {#each personQuery.current as person (person.id)}
          {#if person}
            <PersonItem
              firstName={person.user!.firstName!}
              lastName={person.user!.lastName!}
              id={person.id}
              image={wrapApollo(person.user?.image)}
            />
          {/if}
        {:else}
          <PeopleEmptyState {isAdmin} />
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
