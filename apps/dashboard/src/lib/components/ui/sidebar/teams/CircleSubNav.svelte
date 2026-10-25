<script lang="ts">
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { CIRCLE_CHAT_VIEW_ITEMS } from "$lib/components/circleChat/shell/circleViewItems";
  import {
    CIRCLE_CHAT_NAV_VIEWS,
    circleChatViewPath,
  } from "$lib/components/circleChat/shell/circleViews";
  import { useCircleNeedsMe } from "$lib/components/circleChat/shell/needsMe.svelte";
  import { unseenLabel } from "$lib/components/teams/apps/unseen";
  import { useAppStreamUnseen } from "$lib/components/teams/apps/useAppStreamUnseen.svelte";
  import SidebarLinkMenu from "$lib/components/ui/sidebar/SidebarLinkMenu.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { useCircleChatPrefetch } from "$lib/prefetches/useCircleChatPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    slug: string;
    teamId: string;
    activeView: CircleChatView | undefined;
    unreadCount: number;
    ambient: boolean;
    onNavigate: () => void;
  }

  const { slug, teamId, activeView, unreadCount, ambient, onNavigate }: Props = $props();

  const needsMe = useCircleNeedsMe(() => teamId);
  const permissions = useCirclePermissions(() => ({ slug }));
  const streamsQuery = useZeroQuery(() => queries.appStreams.forCircle({ teamId }), {
    ttl: "5m",
  });
  const streams = $derived(streamsQuery.current ?? []);
  const appUnseen = useAppStreamUnseen(() => ({
    teamId,
    streams,
    myMembershipCreatedAt: permissions.member?.createdAt ?? null,
  }));
  const appsShown = $derived(streams.length > 0 || activeView === "apps");
  const appUnseenLabel = $derived(unseenLabel(appUnseen.total));
  type NavView = (typeof CIRCLE_CHAT_NAV_VIEWS)[number];

  const intents: Readonly<Record<NavView, ReturnType<typeof usePrefetchIntent>>> = {
    chat: usePrefetchIntent(),
    conversations: usePrefetchIntent(),
    apps: usePrefetchIntent(),
  };
  const intentView = $derived(CIRCLE_CHAT_NAV_VIEWS.find((view) => intents[view].active));

  useCircleChatPrefetch(() => ({
    teamId: intentView === undefined ? undefined : teamId,
    view: intentView,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const BUTTON_CLASS =
    "data-[active=true]:font-medium desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25";
</script>

<Sidebar.MenuSub class="mt-px mr-0 border-l-transparent py-0 pr-0" {...testIdProps("circleSubNav")}>
  {#each CIRCLE_CHAT_NAV_VIEWS as view (view)}
    {@const item = CIRCLE_CHAT_VIEW_ITEMS[view]}
    {@const active = activeView === view}
    {#if view !== "apps" || appsShown}
      {@const href = circleChatViewPath({ teamSlug: slug, view })}
      <SidebarLinkMenu {href}>
        <Sidebar.MenuSubItem>
          <Sidebar.MenuSubButton isActive={active} class={BUTTON_CLASS}>
            {#snippet child({ props })}
              <a
                {href}
                {...props}
                draggable="false"
                aria-current={active ? "page" : undefined}
                data-circle-view={view}
                onclick={onNavigate}
                {@attach intents[view].attach}
              >
                <item.icon />
                <span class="min-w-0 flex-1 truncate">{item.label()}</span>
                {#if view === "chat" && unreadCount > 0}
                  <span class="shrink-0 text-xs font-medium tabular-nums" data-chat-unread="count"
                    >{unreadCount}</span
                  >
                {:else if view === "chat" && ambient}
                  <span
                    class="size-2 shrink-0 rounded-full bg-brand-500"
                    aria-hidden="true"
                    data-chat-unread="dot"
                  ></span>
                {:else if view === "conversations" && needsMe.label}
                  <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
                    <span class="sr-only"
                      >{m.circle_chat_shell_waiting_on_you({ count: needsMe.label })}</span
                    >
                    <span aria-hidden="true">{needsMe.label}</span>
                  </span>
                {:else if view === "apps" && appUnseen.total > 0}
                  <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
                    <span class="sr-only"
                      >{m.circles_apps_nav_unseen({ count: appUnseenLabel })}</span
                    >
                    <span aria-hidden="true">{appUnseenLabel}</span>
                  </span>
                {/if}
              </a>
            {/snippet}
          </Sidebar.MenuSubButton>
        </Sidebar.MenuSubItem>
      </SidebarLinkMenu>
    {/if}
  {/each}
</Sidebar.MenuSub>
