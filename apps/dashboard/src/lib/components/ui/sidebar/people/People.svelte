<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Plus from "@lucide/svelte/icons/plus";
  import { queries } from "@reintersect/backend/zero";
  import { cn, mergeProps, Sidebar } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import {
    PeopleEmptyState,
    PeopleError,
    PeopleSkeleton,
    PersonItem,
  } from "$lib/components/ui/sidebar/people";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import { testIdProps, wrapApollo } from "$lib/utils";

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

<Sidebar.Group class="desktop:no-drag" {...testIdProps("peopleSidebar")}>
  <Sidebar.GroupLabel>
    {#snippet child({ props })}
      <div
        {...mergeProps(props, {
          class: cn(
            props.class as string | undefined,
            "flex w-full min-w-0 items-center justify-start gap-2 font-semibold uppercase",
          ),
        })}
      >
        <span>People</span>
        {#if personQuery.incompleteWithData}
          <StaggeredShow delay={300}>
            <LoaderCircle
              class="size-3.5 shrink-0 animate-spin text-muted-foreground"
              aria-label="Loading people"
            />
          </StaggeredShow>
        {/if}
      </div>
    {/snippet}
  </Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if personQuery.error}
        <PeopleError onRetry={() => personQuery.refetch()} />
      {:else if personQuery.notFound}
        <PeopleEmptyState {isAdmin} />
      {:else if personQuery.current?.length}
        {#each sortedPeople as person (person.id)}
          {#if person.user?.firstName != null && person.user?.lastName != null}
            <PersonItem
              firstName={person.user.firstName}
              lastName={person.user.lastName}
              id={person.id}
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
              <span>Invite new person</span>
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        {/if}
      {:else}
        <PeopleSkeleton />
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
