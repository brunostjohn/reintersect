<script lang="ts" module>
import type { Component } from "svelte";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Users from "@lucide/svelte/icons/users";
  import EditModalGeneral from "$lib/components/teams/EditModalGeneral.svelte";
  import EditModalMembers from "$lib/components/teams/EditModalMembers.svelte";

  export const PAGES = {
    general: {
      name: "General",
      icon: Pencil as Component,
      contents: EditModalGeneral,
    },
    members: {
      name: "Members",
      icon: Users as Component,
      contents: EditModalMembers,
    },
  } as const;
</script>

<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
    import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";

    interface Props {
      name: string;
      slug: string;
      imageUrl?: string;
      onSuccess: () => void;
    }

    const { name, slug, imageUrl, onSuccess }: Props = $props();

    const currentPage = useQueryState(
      "editPage",
      parseAsStringLiteral<keyof typeof PAGES>(
        Object.keys(PAGES) as (keyof typeof PAGES)[]
      ).withDefault("general")
    );
    const currentPageData = $derived(PAGES[currentPage.current ?? "general"]);
</script>

<Sidebar.Provider class="items-start">
  <Sidebar.Root collapsible="none">
    <Sidebar.Content>
      <Sidebar.Group>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each Object.entries(PAGES) as [name, { name: pageName, icon: Icon }] (name)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton isActive={name === currentPage.current}>
                  {#snippet child({ props })}
                    <button
                      {...props}
                      type="button"
                      onclick={() => (currentPage.current = name as keyof typeof PAGES)}
                    >
                      <Icon />
                      <span>{pageName}</span>
                    </button>
                  {/snippet}
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </Sidebar.Content>
  </Sidebar.Root>
  <main class="flex h-full flex-1 flex-col overflow-hidden">
    <div class="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
      <currentPageData.contents {slug} {name} {imageUrl} {onSuccess} />
    </div>
  </main>
</Sidebar.Provider>
