<script lang="ts">
  import { Sidebar, Breadcrumb } from "@reintersect/ui";
  import { Pencil, Users } from "@reintersect/ui/icons";

  interface Props {
    name: string;
    slug: string;
  }

  const { name }: Props = $props();

  const data = {
    nav: [
      { name: "General", icon: Pencil },
      { name: "Members", icon: Users },
    ],
  };
</script>

<Sidebar.Provider class="items-start">
  <Sidebar.Root collapsible="none">
    <Sidebar.Content>
      <Sidebar.Group>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each data.nav as item (item.name)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton isActive={item.name === "Messages & media"}>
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
    </Sidebar.Content>
  </Sidebar.Root>
  <main class="flex flex-1 flex-col overflow-hidden">
    <header
      class="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12"
    >
      <div class="flex items-center gap-2 px-4">
        <Breadcrumb.Root>
          <Breadcrumb.List>
            <Breadcrumb.Item class="hidden md:block">
              <Breadcrumb.Link href="#">{name} Settings</Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator class="hidden md:block" />
            <Breadcrumb.Item>
              <Breadcrumb.Page>General</Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.List>
        </Breadcrumb.Root>
      </div>
    </header>
    <div class="flex flex-1 flex-col gap-4 overflow-y-auto p-4 pt-0">
      {#each Array.from({ length: 10 }) as _, i (i)}
        <div class="bg-muted/50 aspect-video max-w-3xl rounded-xl"></div>
      {/each}
    </div>
  </main>
</Sidebar.Provider>
