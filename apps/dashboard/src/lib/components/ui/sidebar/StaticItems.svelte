<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import Bell from "@lucide/svelte/icons/bell";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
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
  import { useStoryUnreadCount } from "$lib/components/stories/storyUnread.svelte";
  import SidebarLinkMenu from "$lib/components/ui/sidebar/SidebarLinkMenu.svelte";
  import { useSettingsSidebarArm } from "$lib/components/ui/sidebar/sidebarSwapContext.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import ActivityPrefetch from "$lib/prefetches/ActivityPrefetch.svelte";
  import HomePrefetch from "$lib/prefetches/HomePrefetch.svelte";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import StoriesPrefetch from "$lib/prefetches/StoriesPrefetch.svelte";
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

  const countBadge = (count: number) => (count >= 100 ? "99+" : String(count));

  const startupIdle = useStartupIdle();
  const unreadQuery = useZeroQuery(() =>
    startupIdle.current ? queries.activity.unreadCount() : undefined,
  );
  const unreadCount = $derived(unreadQuery.current?.length ?? 0);
  const unreadLabel = $derived(
    unreadCount > NEEDS_YOU_BADGE_CAP ? m.activity_badge_cap() : String(unreadCount),
  );
  const unreadStories = useStoryUnreadCount(() => startupIdle.current);
  const homeIntent = usePrefetchIntent();
  const activityIntent = usePrefetchIntent();
  const storiesIntent = usePrefetchIntent();
  const settingsIntent = usePrefetchIntent();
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
      badge: undefined,
      intent: homeIntent.attach,
    },
    {
      title: m.activity_title(),
      url: "/activity",
      href: "/activity?from=sidebar",
      icon: Bell,
      badge: unreadCount > 0 ? unreadLabel : undefined,
      intent: activityIntent.attach,
    },
    {
      title: m.stories_title(),
      url: "/stories",
      href: "/stories",
      icon: BookOpenText,
      badge: unreadStories.current > 0 ? countBadge(unreadStories.current) : undefined,
      intent: storiesIntent.attach,
    },
    ...(draftCount > 0
      ? [
          {
            title: m.common_labels_drafts(),
            url: "/drafts",
            href: "/drafts",
            icon: FileText,
            badge: countBadge(draftCount),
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

{#if homeIntent.active}
  <HomePrefetch />
{/if}

{#if activityIntent.active}
  <ActivityPrefetch />
{/if}

{#if storiesIntent.active}
  <StoriesPrefetch />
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
