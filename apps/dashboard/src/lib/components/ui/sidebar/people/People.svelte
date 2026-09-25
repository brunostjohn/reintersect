<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import {
    PeopleEmptyState,
    PeopleError,
    PeopleSkeleton,
    PersonItem,
  } from "$lib/components/ui/sidebar/people";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";

  const personQuery = useZeroQuery(() => queries.people.myPeople());

  function sortPeople(people: QueryResultType<typeof queries.people.myPeople>) {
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

  const orgPermissions = useOrgPermissions();
  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<SidebarSection
  sectionKey="people"
  label={m.common_labels_people()}
  loading={personQuery.incompleteWithData}
  loadingLabel={m.sidebar_people_loading()}
  testId="peopleSidebar"
>
  <Sidebar.Menu>
    {#if personQuery.error}
      <PeopleError onRetry={() => personQuery.refetch()} />
    {:else if personQuery.notFound}
      <PeopleEmptyState {isAdmin} />
    {:else if personQuery.current?.length}
      {#each sortedPeople as person (person.id)}
        {#if person.user?.firstName != null && person.user?.lastName != null}
          <PersonItem
            id={person.id}
            user={person.user}
            conversation={person.fromConversations[0]}
            timeZone={person.timeZone}
          />
        {/if}
      {/each}
      {#if isAdmin}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton
            class="text-muted-foreground hover:text-primary desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
            onclick={() =>
                goto("/settings/workspace/invites?invite=true", {
                  state: { settingsReturnMeToUrl: page.url.pathname },
                })}
          >
            <Plus />
            <span>{m.sidebar_people_invite_new_person()}</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/if}
    {:else}
      <PeopleSkeleton />
    {/if}
  </Sidebar.Menu>
</SidebarSection>
