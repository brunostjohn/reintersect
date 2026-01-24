<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import PersonItem from "./PersonItem.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";
  import PeopleEmptyState from "./PeopleEmptyState.svelte";
  import { Plus } from "@reintersect/ui/icons";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { testIdProps } from "$lib/utils";

  const personQuery = useZeroQuery((ctx) =>
    queries.people.myPeople({ memberId: ctx.memberId, orgId: ctx.orgId })
  );

  function sortPeople(people: typeof personQuery.current) {
    // Create a snapshot of the people array
    const peopleSnapshot = $state.snapshot(people);

    return peopleSnapshot.sort((a, b) => {
      const aMessageTime = a.fromChatMessages?.createdAt ?? 0;
      const bMessageTime = b.fromChatMessages?.createdAt ?? 0;
      const aHasMessage = aMessageTime > 0;
      const bHasMessage = bMessageTime > 0;

      // If one has a message and the other doesn't, prioritize the one with a message
      if (aHasMessage && !bHasMessage) return -1;
      if (!aHasMessage && bHasMessage) return 1;

      // If both have messages, sort by message time (most recent first)
      if (aHasMessage && bHasMessage) {
        return bMessageTime - aMessageTime;
      }

      // If neither has a message, sort alphabetically by name
      return a.user?.firstName?.localeCompare(b.user?.firstName ?? "") ?? 0;
    });
  }

  const sortedPeople = $derived(sortPeople(personQuery.current ?? []));

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  const isAdmin = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"
  );
</script>

<Sidebar.Group class="desktop:no-drag" {...testIdProps("peopleSidebar")}>
  <Sidebar.GroupLabel class="font-semibold uppercase">People</Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if sortedPeople}
        {#each sortedPeople as person (person.id)}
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
        {#if (sortedPeople?.length ?? 0) > 0 && (meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner")}
          <Sidebar.MenuItem>
            <Sidebar.MenuButton
              class="text-muted-foreground hover:text-primary"
              onclick={() =>
                goto("/settings/workspace/members?invite=true", {
                  state: { settingsReturnMeToUrl: page.url.pathname },
                })}
            >
              <Plus />
              <span>Invite new person</span>
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        {/if}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
