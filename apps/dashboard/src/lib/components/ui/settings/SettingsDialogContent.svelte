<script lang="ts">
  import { Sidebar, Breadcrumb } from "@reintersect/ui";
  import { User, Users } from "@reintersect/ui/icons";
  import { Members } from "./parts/organisation";
  import { Profile } from "./parts/user";

  const data = {
    User: [{ name: "Profile", icon: User, component: Profile }],
    Organization: [{ name: "Members", icon: Users, component: Members }],
  } as const;

  let activeTab = $state("User.Profile");
  let activeTabComponent = $derived(
    data[activeTab.split(".")[0]][activeTab.split(".")[1]].component
  );
</script>

<Sidebar.Provider class="items-start">
  <Sidebar.Root collapsible="none" class="hidden md:flex">
    <Sidebar.Content>
      {#each Object.entries(data) as [key, value]}
        <Sidebar.Group>
          <Sidebar.GroupLabel class="font-semibold uppercase">{key}</Sidebar.GroupLabel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {#each value as item (item.name)}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton
                    isActive={activeTab === `${key}.${item.name}`}
                    onclick={() => (activeTab = `${key}.${item.name}`)}
                  >
                    {#snippet child({ props })}
                      <a href="##" {...props}>
                        <item.icon />
                        <span>{item.name}</span>
                      </a>
                    {/snippet}
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              {/each}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      {/each}
    </Sidebar.Content>
  </Sidebar.Root>
  <main class="flex h-[480px] flex-1 flex-col overflow-hidden">
    <div class="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
      <activeTabComponent />
    </div>
  </main>
</Sidebar.Provider>
