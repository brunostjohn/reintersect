<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import PersonItem from "./PersonItem.svelte";
  import { eden } from "$lib/backendClient";

  const personQuery = eden.people.get.createQuery();
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">People</Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if $personQuery?.data}
        {#each $personQuery?.data as person (person.id)}
          <PersonItem
            firstName={person.user.firstName!}
            lastName={person.user.lastName!}
            id={person.id}
            image={person.user.imageUrl ?? undefined}
          />
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
