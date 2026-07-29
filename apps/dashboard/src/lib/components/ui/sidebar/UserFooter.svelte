<script lang="ts">
  import { hide, onUnreadCountChange, show } from "@intercom/messenger-js-sdk";
  import BadgePlus from "@lucide/svelte/icons/badge-plus";
  import HeartHandshake from "@lucide/svelte/icons/heart-handshake";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Monitor from "@lucide/svelte/icons/monitor";
  import Moon from "@lucide/svelte/icons/moon";
  import SquareKanban from "@lucide/svelte/icons/square-kanban";
  import Sun from "@lucide/svelte/icons/sun";
  import { Button, cn, Dropdown, Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { openChangelogPopup } from "featurebase-js";
  import { userPrefersMode } from "mode-watcher";
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import UserFooterWarnings from "$lib/components/ui/sidebar/warnings/UserFooterWarnings.svelte";
  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useIsDesktop } from "$lib/hooks";
  import { createLogoutMutation } from "$lib/logout";
  import { usePushNotifications } from "$lib/pushNotifications";

  const isDesktop = useIsDesktop();
  const pushNotifications = usePushNotifications();
  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const logoutMutation = createLogoutMutation({
    unregisterCurrentDevice: () => pushNotifications.unregisterCurrentDevice(),
  });

  let accountMenuOpen = $state(false);

  const THEME_OPTIONS = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ] as const;

  const handleChangelog = () => {
    openChangelogPopup();
    accountMenuOpen = false;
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

{#snippet accountMenu()}
  <Dropdown.Root bind:open={accountMenuOpen}>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn("flex h-full w-full flex-row items-center justify-start gap-2 p-2 desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25")}
        >
          <UserAvatar class="size-8" placeholderClass="text-xs" />
          <div class="flex flex-col items-start justify-start">
            <p class="text-sm font-medium">
              {meMemberQuery.current?.user?.firstName}
              {meMemberQuery.current?.user?.lastName}
            </p>
            {#if meMemberQuery.current?.subtitle}
              <p class="text-xs text-muted-foreground">{meMemberQuery.current.subtitle}</p>
            {/if}
          </div>
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content
      class={cn(
        "w-[--bits-dropdown-menu-anchor-width] min-w-56 rounded-lg",
        isDesktop.current ? "" : "bg-opacity-50 backdrop-blur-lg"
      )}
      align="end"
      sideOffset={4}
    >
      <Dropdown.Label class="p-0 font-normal">
        <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
          <AvatarWrapper memberId={meMemberQuery.current?.id} class="size-8" />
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
      <Dropdown.Group>
        <Dropdown.GroupHeading class="text-xs font-normal text-muted-foreground">
          Theme
        </Dropdown.GroupHeading>
        <Dropdown.RadioGroup bind:value={userPrefersMode.current}>
          {#each THEME_OPTIONS as option (option.value)}
            <Dropdown.RadioItem value={option.value} closeOnSelect={false}>
              <option.icon class="mr-2 size-4 shrink-0" />
              {option.label}
            </Dropdown.RadioItem>
          {/each}
        </Dropdown.RadioGroup>
      </Dropdown.Group>
      <Dropdown.Separator />
      <Dropdown.Item onSelect={intercomToggle}>
        <HeartHandshake />
        Support

        {#if unreadCount > 0}
          <div
            class="ml-auto flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-xs text-destructive-foreground"
          >
            <span>{unreadCount}</span>
          </div>
        {/if}
      </Dropdown.Item>
      <Dropdown.Item>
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
      </Dropdown.Item>
      <Dropdown.Item onSelect={handleChangelog}>
        <BadgePlus />
        Changelog
      </Dropdown.Item>
      <Dropdown.Item disabled={logoutMutation.isPending} onSelect={() => logoutMutation.mutate()}>
        <LogOut />
        {#if logoutMutation.isPending}
          Signing out…
        {:else}
          Sign out
        {/if}
      </Dropdown.Item>
    </Dropdown.Content>
  </Dropdown.Root>
{/snippet}

<Sidebar.Footer class="flex flex-col items-center justify-between">
  <UserFooterWarnings />
  {@render accountMenu()}
</Sidebar.Footer>
