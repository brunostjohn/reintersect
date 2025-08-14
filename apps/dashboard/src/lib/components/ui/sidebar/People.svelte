<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Sticker } from "@reintersect/ui/icons";
  import PersonItem from "./PersonItem.svelte";
  import { eden } from "$lib/backendClient";

  const personQuery = eden.people.get.createQuery();
</script>

<Sidebar.Group class="desktop:no-drag">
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
        {:else}
          <div
            class="mx-2 p-4 rounded-md text-muted-foreground flex items-center flex-col justify-center border gap-2"
          >
            <Sticker />
            <p class="text-xs text-center">
              Your team isn't here yet. Try inviting them to join you.
            </p>
          </div>
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
