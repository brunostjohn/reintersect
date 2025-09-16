<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Sticker } from "@reintersect/ui/icons";
  import PersonItem from "./PersonItem.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { myPeople } from "@reintersect/backend/zeroSchema";
  import { useSession } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  const session = useSession();
  const personQuery = useZeroQuery(() =>
    myPeople({
      memberId: $session.data?.member?.id ?? "",
      orgId: $session.data?.member?.organizationId ?? "",
      userId: $session.data?.member?.userId ?? "",
    })
  );
</script>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupLabel class="font-semibold uppercase">People</Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if personQuery.current && personQuery.current.length > 0}
        {#each personQuery.current as person (person.id)}
          {#if person}
            <PersonItem
              firstName={person.user?.firstName!}
              lastName={person.user?.lastName!}
              id={person.id}
              image={wrapApollo(person.user?.image)}
            />
          {/if}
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
