<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import Bell from "@lucide/svelte/icons/bell";
  import FileText from "@lucide/svelte/icons/file-text";
  import House from "@lucide/svelte/icons/house";
  import Settings from "@lucide/svelte/icons/settings";
  import { m } from "@reintersect/copy/messages";
  import { NEEDS_YOU_BADGE_CAP } from "@reintersect/effect/schema";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import SidebarLinkMenu from "$lib/components/ui/sidebar/SidebarLinkMenu.svelte";
  import { useSettingsSidebarArm } from "$lib/components/ui/sidebar/sidebarSwapContext.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import ActivityPrefetch from "$lib/prefetches/ActivityPrefetch.svelte";
  import HomePrefetch from "$lib/prefetches/HomePrefetch.svelte";
  import NotificationsPrefetch from "$lib/prefetches/NotificationsPrefetch.svelte";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface NavItem {
    readonly title: string;
    readonly icon: typeof Bell;
    readonly badge: string | undefined;
    readonly url?: string;
    readonly href: string;
    readonly onclick?: (event: MouseEvent) => void;
    readonly intent?: Attachment<HTMLElement>;
  }

  const flag = useCircleChatFlag();
  const startupIdle = useStartupIdle();
  const activityOn = $derived(flag.flagValue === true);
  const notificationsQuery = useZeroQuery(() =>
    activityOn ? undefined : queries.notifications.badge({ isArchived: false }),
  );
  const needsYouQuery = useZeroQuery(() =>
    activityOn && startupIdle.current ? queries.activity.needsYouCount() : undefined,
  );
  const needsYouCount = $derived(needsYouQuery.current?.length ?? 0);
  const needsYouLabel = $derived(
    needsYouCount > NEEDS_YOU_BADGE_CAP ? m.activity_badge_cap() : String(needsYouCount),
  );
  const notificationCount = $derived(notificationsQuery.current?.length ?? 0);
  const homeIntent = usePrefetchIntent();
  const activityIntent = usePrefetchIntent();
  const settingsIntent = usePrefetchIntent();
  const unreadNotificationLabel = $derived(
    notificationCount >= 100 ? "99+" : String(notificationCount),
  );
  const draftsQuery = useZeroQuery(() => queries.postDrafts.mine());
  const draftCount = $derived(draftsQuery.current?.length ?? 0);
  const sidebar = Sidebar.useSidebar();
  const settingsHref = resolve("/settings");

  useSettingsSidebarArm(() => settingsIntent.active);

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const openSettings = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;

    event.preventDefault();
    closeMobileSidebar();
    void goto(settingsHref, { state: { settingsReturnMeToUrl: page.url.pathname } });
  };

  const items = $derived<ReadonlyArray<NavItem>>([
    {
      title: m.sidebar_nav_home(),
      url: "/",
      href: "/",
      icon: House,
      badge: !activityOn && notificationCount > 0 ? unreadNotificationLabel : undefined,
      intent: homeIntent.attach,
    },
    ...(activityOn
      ? [
          {
            title: m.activity_title(),
            url: "/activity",
            href: "/activity?from=sidebar",
            icon: Bell,
            badge: needsYouCount > 0 ? needsYouLabel : undefined,
            intent: activityIntent.attach,
          },
        ]
      : []),
    ...(draftCount > 0
      ? [
          {
            title: m.common_labels_drafts(),
            url: "/drafts",
            href: "/drafts",
            icon: FileText,
            badge: draftCount >= 100 ? "99+" : String(draftCount),
          },
        ]
      : []),
    {
      title: m.common_labels_settings(),
      href: settingsHref,
      onclick: openSettings,
      icon: Settings,
      badge: undefined,
      intent: settingsIntent.attach,
    },
  ]);
</script>

{#if homeIntent.active && activityOn}
  <HomePrefetch />
{:else if homeIntent.active}
  <NotificationsPrefetch />
{/if}

{#if activityIntent.active && activityOn}
  <ActivityPrefetch />
{/if}

{#if settingsIntent.active}
  <SettingsPrefetch />
{/if}

<Sidebar.Group>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#each items as item (item.title)}
        <SidebarLinkMenu href={item.href}>
          <Sidebar.MenuItem>
            <Sidebar.MenuButton
              class="desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25"
              isActive={item.url === "/"
                ? page.url.pathname === "/"
                : !!item.url && page.url.pathname.startsWith(item.url)}
            >
              {#snippet child({ props })}
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                <a
                  href={item.href}
                  {...props}
                  onclick={item.onclick ?? closeMobileSidebar}
                  {@attach item.intent}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </a>
              {/snippet}
            </Sidebar.MenuButton>
            {#if item.badge}
              <Sidebar.MenuBadge
                class="animate-in fade-in-0 duration-150 motion-reduce:animate-none"
              >
                {item.badge}
              </Sidebar.MenuBadge>
            {/if}
          </Sidebar.MenuItem>
        </SidebarLinkMenu>
      {/each}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
