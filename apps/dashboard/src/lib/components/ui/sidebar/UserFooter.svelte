<script lang="ts">
  import { Button, Sidebar, Dropdown, Avatar, cn } from "@reintersect/ui";
  import { LogOut, Moon } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { useSession } from "$lib/hooks";
  import UserAvatar from "../UserAvatar.svelte";
  import { auth } from "$lib/authClient";
  import { goto } from "$app/navigation";
  import { eden } from "$lib/backendClient";

  const session = useSession();
  const { user } = $derived(session);
  const utils = eden.getUtils();
  const qc = useQueryClient();
  const initials = $derived((user?.firstName?.charAt(0) ?? "") + (user?.lastName?.charAt(0) ?? ""));

  const handleSignOut = async () => {
    const { error } = await auth.signOut({
      fetchOptions: {
        // eslint-disable-next-line no-void
        onError: (e) => void toast.error("Failed to sign out"),
        // eslint-disable-next-line no-void
        onSuccess: (e) => void toast.success("Signed out!"),
      },
    });
    if (error) {
      toast.error("Failed to sign out");
    }

    await utils.invalidate();
    await qc.invalidateQueries({ queryKey: ["session"] });
  };
</script>

<Sidebar.Footer class="flex flex-row items-center justify-between">
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="flex h-full w-full flex-row items-center justify-start gap-2 p-2"
        >
          <UserAvatar class="size-8" placeholderClass="text-xs" />
          <p class="text-sm font-medium">{user?.firstName} {user?.lastName}</p>
        </Button>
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
            <Avatar.Image src={user?.image} alt={user?.name} />
            <Avatar.Fallback class="rounded-lg">{initials}</Avatar.Fallback>
          </Avatar.Root>
          <div class="grid flex-1 text-left text-sm leading-tight">
            {#if user?.firstName && user?.lastName}
              <span class="truncate font-semibold">{user?.firstName} {user?.lastName}</span>
            {/if}
            <span class="truncate text-xs">{user?.email}</span>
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
  <Button variant="ghost" class="ml-auto aspect-square h-full w-auto p-2">
    <Moon class="size-4" />
  </Button>
</Sidebar.Footer>
