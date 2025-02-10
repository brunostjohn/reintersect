<script lang="ts">
  import { Sidebar, Avatar, Dropdown } from "@reintersect/ui";

  const userInitials = "BS";
</script>

<Sidebar.Header>
  <Sidebar.Menu class="align-center flex flex-row items-center justify-between">
    {#if !globalThis.RE_IN_DESKTOP_ENV}
      <Sidebar.MenuItem class="ml-2" style="app-region: no-drag;">
        <div class="align-center flex h-10 w-10 items-center justify-center rounded-md bg-blue-700">
          <span class="text-xs">LOGO</span>
        </div>
      </Sidebar.MenuItem>
    {/if}
    <Sidebar.MenuItem class="ml-auto" style="app-region: no-drag;">
      <Dropdown.Root>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            <Sidebar.MenuButton
              {...props}
              class="align-center flex aspect-square h-10 w-fit items-center justify-center rounded-full p-0"
            >
              <Avatar.Root>
                <Avatar.Image
                  src="https://media.licdn.com/dms/image/v2/D4E03AQEM7WrKhRVXFg/profile-displayphoto-shrink_800_800/B4EZSxQhIAHMAc-/0/1738140699325?e=1744848000&v=beta&t=KyoGvcC1P8EfAXMLYu7LuOCRiuQDMeOPNy2WLUllZJo"
                />
                <Avatar.Fallback>
                  {userInitials}
                </Avatar.Fallback>
              </Avatar.Root>
            </Sidebar.MenuButton>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content>
          <Dropdown.Item>
            <a href="#">Profile</a>
          </Dropdown.Item>
          <Dropdown.Item>
            <a href="#">Settings</a>
          </Dropdown.Item>
          <Dropdown.Item>
            <a href="#">Logout</a>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
</Sidebar.Header>
