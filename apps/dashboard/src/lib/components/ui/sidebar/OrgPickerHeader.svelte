<script lang="ts">
  import { Button, Dropdown, Sidebar } from "@reintersect/ui";
  import { ChevronsUpDown, Search } from "@reintersect/ui/icons";
  import { composerState } from "$lib/components/composer";
</script>

<Sidebar.Header>
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button {...props} class="flex flex-row items-center gap-2 p-2" variant="ghost">
          <img src="https://avatar.vercel.sh/acme" alt="Acme" class="size-6 rounded-md" />
          <p class="font-medium">Acme Inc.</p>
          <ChevronsUpDown class="ml-auto size-4 text-muted-foreground" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content class="w-64">
      <Dropdown.Item>
        <img src="https://avatar.vercel.sh/acme" alt="Acme" class="size-6 rounded-md" />
        <p class="font-medium">Acme Inc.</p>
      </Dropdown.Item>
    </Dropdown.Content>
  </Dropdown.Root>

  <div class="mx-2 flex flex-row gap-2">
    <Button
      variant="secondary"
      class="h-fit w-full p-2"
      onclick={() => (composerState.open = true)}
    >
      New Post
      <span class="text-xs text-muted-foreground">⇧N</span>
    </Button>
    <Button variant="secondary" class="aspect-square h-full w-auto p-2">
      <Search class="size-4" />
      <span class="sr-only">Search</span>
    </Button>
  </div>
</Sidebar.Header>
