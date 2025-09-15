<script lang="ts">
  import { Button, Sidebar, Dropdown, Avatar, cn } from "@reintersect/ui";
  import { HeartHandshake, LogOut } from "@reintersect/ui/icons";
  import { toast } from "svelte-sonner";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { hide, onUnreadCountChange, show } from "@intercom/messenger-js-sdk";
  import { onMount } from "svelte";
  import { useSession } from "$lib/hooks";
  import UserAvatar from "../UserAvatar.svelte";
  import { auth } from "$lib/authClient";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { dropAllDatabases } from "@rocicorp/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { meMember } from "@reintersect/backend/zeroSchema";
  import { wrapApollo } from "$lib/utils";

  const session = useSession();
  const qc = useQueryClient();

  const meMemberQuery = useZeroQuery(() =>
    meMember({
      memberId: $session.data?.member?.id,
      orgId: $session.data?.session?.activeOrganizationId,
      userId: $session.data?.user?.id,
    })
  );

  const initials = $derived(
    (meMemberQuery.current?.user?.firstName?.charAt(0) ?? "") +
      (meMemberQuery.current?.user?.lastName?.charAt(0) ?? "")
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

  let intercomOpen = $state(false);
  let unreadCount = $state(0);
  const intercomToggle = () => {
    if (intercomOpen) {
      hide();
      intercomOpen = false;
    } else {
      show();
      intercomOpen = true;
    }
  };

  onMount(() => {
    onUnreadCountChange((count: number) => {
      if (count < 1) return;

      unreadCount = count;
      toast.info(`You have ${count} unread messages from support.`, {
        action: {
          label: "View",
          onClick: () => {
            show();
            intercomOpen = true;
          },
        },
      });
    });
  });
</script>

<Sidebar.Footer class="desktop:no-drag flex flex-row items-center justify-between">
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class="flex h-full w-full flex-row items-center justify-start gap-2 p-2"
        >
          <UserAvatar class="size-8" placeholderClass="text-xs" />
          <p class="text-sm font-medium">
            {meMemberQuery.current?.user?.firstName}
            {meMemberQuery.current?.user?.lastName}
          </p>
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content
      class={cn(
        "desktop:no-drag w-[--bits-dropdown-menu-anchor-width] min-w-56 rounded-lg",
        globalThis.RE_IN_DESKTOP_ENV ? "" : "bg-opacity-50 backdrop-blur-lg"
      )}
      align="end"
      sideOffset={4}
    >
      <Dropdown.Label class="p-0 font-normal">
        <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
          <Avatar.Root class="h-8 w-8 rounded-lg">
            <Avatar.Image
              src={wrapApollo(meMemberQuery.current?.user?.image)}
              alt={meMemberQuery.current?.user?.name}
            />
            <Avatar.Fallback class="rounded-lg">{initials}</Avatar.Fallback>
          </Avatar.Root>
          <div class="grid flex-1 text-left text-sm leading-tight">
            {#if meMemberQuery.current?.user?.firstName && meMemberQuery.current?.user?.lastName}
              <span class="truncate font-semibold"
                >{meMemberQuery.current?.user?.firstName}
                {meMemberQuery.current?.user?.lastName}</span
              >
            {/if}
            <span class="truncate text-xs">{meMemberQuery.current?.user?.email}</span>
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
      <Dropdown.Item onSelect={intercomToggle}>
        <HeartHandshake />
        Support

        {#if unreadCount > 0}
          <div
            class="ml-auto flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-xs text-white"
          >
            <span>{unreadCount}</span>
          </div>
        {/if}
      </Dropdown.Item>
      <!-- <Dropdown.Item>
        <a
          class="contents"
          data-featurebase-link
          href="https://roadmap.reintersect.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <SquareKanban />
          Roadmap
        </a>
      </Dropdown.Item> -->
      <Dropdown.Item onSelect={handleSignOut}>
        <LogOut />
        Sign out
      </Dropdown.Item>
    </Dropdown.Content>
  </Dropdown.Root>
  <!-- <Button variant="ghost" class="ml-auto aspect-square h-full w-auto p-2">
    <Moon class="size-4" />
  </Button> -->
</Sidebar.Footer>
