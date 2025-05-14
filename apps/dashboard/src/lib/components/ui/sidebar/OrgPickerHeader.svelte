<script lang="ts">
  import { Avatar, Button, Dropdown, Sidebar, Skeleton } from "@reintersect/ui";
  import { Check, ChevronsUpDown, Search } from "@reintersect/ui/icons";
  import { composerState } from "$lib/components/composer";

  import { eden } from "$lib/backendClient";

  const orgsQuery = eden.organisations.get.createQuery();
  const activeOrg = $derived($orgsQuery.data?.find((org) => org.active));
</script>

<Sidebar.Header>
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          class="flex flex-row items-center gap-2 p-2"
          variant="ghost"
          disabled={!$orgsQuery.data}
        >
          {#if $orgsQuery.data}
            <Avatar.Root class="size-6 rounded-md">
              <Avatar.Image src={activeOrg?.logoUrl} alt={activeOrg?.name} />
              <Avatar.Fallback class="size-6 rounded-md text-xs">
                {activeOrg?.name.slice(0, 2).toUpperCase()}
              </Avatar.Fallback>
            </Avatar.Root>
            <p class="font-medium">{activeOrg?.name}</p>
          {:else}
            <img src="https://avatar.vercel.sh/acme" alt="Acme" class="size-6 rounded-md" />
            <Skeleton class="h-4 w-24" />
          {/if}
          <ChevronsUpDown class="text-muted-foreground ml-auto size-4" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content class="w-64">
      {#each $orgsQuery.data ?? [] as org}
        <Dropdown.Item>
          <Avatar.Root class="size-6 rounded-md">
            <Avatar.Image src={org.logoUrl} alt={org.name} />
            <Avatar.Fallback class="size-6 rounded-md text-xs">
              {org.name.slice(0, 2).toUpperCase()}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="font-medium">{org.name}</p>
          {#if org.active}
            <Check class="text-muted-foreground ml-auto size-4" />
          {/if}
        </Dropdown.Item>
      {/each}
    </Dropdown.Content>
  </Dropdown.Root>

  <div class="mx-2 flex flex-row gap-2">
    <Button
      variant="secondary"
      class="h-fit w-full p-2"
      onclick={() => (composerState.open = true)}
    >
      New Post
      <span class="text-muted-foreground text-xs">⇧N</span>
    </Button>
    <Button variant="secondary" class="aspect-square h-full w-auto p-2">
      <Search class="size-4" />
      <span class="sr-only">Search</span>
    </Button>
  </div>
</Sidebar.Header>
