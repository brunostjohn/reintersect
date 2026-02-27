<script lang="ts">
  import { Sidebar, Avatar, Dropdown, cn } from "@reintersect/ui";
  import { LogOut } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { auth } from "$lib";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { dropAllDatabases } from "@reintersect/database/zero";
  import { useQueryClient } from "@tanstack/svelte-query";

  const sessionStore = auth.useSession();
  const { data: session } = $derived($sessionStore);
  const qc = useQueryClient();
  const initials = $derived(
    (session?.user?.firstName?.charAt(0) ?? "") + (session?.user?.lastName?.charAt(0) ?? "")
  );

  const handleSignOut = async () => {
    const { error } = await auth.signOut({
      fetchOptions: {
        onError: () => void toast.error("Failed to sign out"),

        onSuccess: () => void toast.success("Signed out!"),
      },
    });
    if (error) {
      toast.error("Failed to sign out");
    }

    await qc.invalidateQueries({ queryKey: ["session"] });
    await qc.refetchQueries({ queryKey: ["session"] });
    await qc.invalidateQueries({ refetchType: "all" });

    const { errors } = await dropAllDatabases();
    if (errors.length > 0) {
      toast.error("Failed to sign out");
    }
    await goto(resolve("/auth"));
  };
</script>

<Sidebar.Header>
  <Sidebar.Menu class="align-center flex flex-row items-center justify-between">
    {#if !globalThis.RE_IN_DESKTOP_ENV}
      <Sidebar.MenuItem class="ml-2" style="app-region: no-drag;">
        <!-- <div class="align-center flex h-10 w-10 items-center justify-center rounded-md bg-blue-700">
          <span class="text-xs">LOGO</span>
        </div> -->
        <span class="text-2xl font-bold">Reintersect</span>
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
              <!-- <Sidebar.MenuButton
        class="align-center flex aspect-square h-10 w-fit items-center justify-center rounded-full p-0"
      > -->
              <Avatar.Root>
                <Avatar.Image src={session?.user?.image} alt={session?.user?.name} />
                <Avatar.Fallback>
                  {initials}
                </Avatar.Fallback>
              </Avatar.Root>
            </Sidebar.MenuButton>
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content
          class={cn(
            "w-[--bits-dropdown-menu-anchor-width] min-w-56 rounded-lg",
            globalThis.RE_IN_DESKTOP_ENV ? "" : "bg-opacity-50 backdrop-blur-lg"
          )}
          align="end"
          sideOffset={4}
        >
          <Dropdown.Label class="p-0 font-normal">
            <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
              <Avatar.Root class="h-8 w-8 rounded-lg">
                <Avatar.Image src={session?.user?.image} alt={session?.user?.name} />
                <Avatar.Fallback class="rounded-lg">{initials}</Avatar.Fallback>
              </Avatar.Root>
              <div class="grid flex-1 text-left text-sm leading-tight">
                {#if session?.user?.firstName && session?.user?.lastName}
                  <span class="truncate font-semibold"
                    >{session.user.firstName} {session.user.lastName}</span
                  >
                {/if}
                <span class="truncate text-xs">{session?.user?.email}</span>
              </div>
            </div>
          </Dropdown.Label>
          <Dropdown.Separator />
          <!-- <Dropdown.Group>
            <Dropdown.Item>
              <Sparkles />
              Upgrade to Pro
            </Dropdown.Item>
          </Dropdown.Group>
          <Dropdown.Separator />
          <Dropdown.Group>
            <Dropdown.Item>
              <BadgeCheck />
              Account
            </Dropdown.Item>
            <Dropdown.Item>
              <CreditCard />
              Billing
            </Dropdown.Item>
            <Dropdown.Item>
              <Bell />
              Notifications
            </Dropdown.Item>
          </Dropdown.Group>
          <Dropdown.Separator /> -->
          <Dropdown.Item onSelect={handleSignOut}>
            <LogOut />
            Sign out
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Root>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
</Sidebar.Header>
