<script lang="ts">
  import { Sidebar, Dropdown, cn } from "@reintersect/ui";
  import { Check, ChevronUp, PlusCircle } from "@reintersect/ui/icons";

  let open = $state(false);
</script>

<Sidebar.Footer style="app-region: no-drag;">
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      <Dropdown.Root bind:open>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            <Sidebar.MenuButton
              {...props}
              class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground h-14"
            >
              <img
                src="https://media.licdn.com/dms/image/v2/D4D0BAQF92CrHowE-Xg/company-logo_200_200/company-logo_200_200/0/1738131535736/earlybird_venture_capital_logo?e=1747267200&v=beta&t=PJugs93WtmLHbWr0zTe62s8LtyTnosxlhhbeHlC6Hvk"
                alt="earlybird logo"
                class="aspect-square h-10 rounded-sm"
              />
              <div class="flex flex-col">
                <p class="font-semibold">Earlybird Venture Capital</p>
                <p class="text-muted-foreground text-xs">akash@earlybird.com</p>
              </div>
              <ChevronUp class={cn("ml-auto transition-all", open ? "rotate-180" : "")} />
            </Sidebar.MenuButton>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content side="top" class="w-[--bits-dropdown-menu-anchor-width]">
          <Dropdown.Item>
            <img
              src="https://media.licdn.com/dms/image/v2/D4D0BAQF92CrHowE-Xg/company-logo_200_200/company-logo_200_200/0/1738131535736/earlybird_venture_capital_logo?e=1747267200&v=beta&t=PJugs93WtmLHbWr0zTe62s8LtyTnosxlhhbeHlC6Hvk"
              alt="earlybird logo"
              class="aspect-square h-10 rounded-sm"
            />
            <div class="flex flex-col">
              <p class="font-semibold">Earlybird Venture Capital</p>
              <p class="text-muted-foreground text-xs">akash@earlybird.com</p>
            </div>
            <Check class="ml-auto" />
          </Dropdown.Item>
          <Dropdown.Item>
            <img
              src="https://images.seeklogo.com/logo-png/52/1/acme-markets-logo-png_seeklogo-528279.png"
              alt="earlybird logo"
              class="aspect-square h-10 rounded-sm"
            />
            <div class="flex flex-col">
              <p class="font-semibold">Acme Inc</p>
              <p class="text-muted-foreground text-xs">akash@acme.com</p>
            </div>
          </Dropdown.Item>
          <Dropdown.Separator />
          <Dropdown.Item class="h-14">
            <div
              class="align-center bg-muted flex aspect-square h-10 items-center justify-center rounded-sm"
            >
              <PlusCircle class="" />
            </div>
            <p>Add a workspace</p>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
</Sidebar.Footer>
