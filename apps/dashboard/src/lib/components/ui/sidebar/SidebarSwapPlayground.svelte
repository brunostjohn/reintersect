<script lang="ts">
  import Bell from "@lucide/svelte/icons/bell";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import CreditCard from "@lucide/svelte/icons/credit-card";
  import FileText from "@lucide/svelte/icons/file-text";
  import House from "@lucide/svelte/icons/house";
  import Mail from "@lucide/svelte/icons/mail";
  import Plug from "@lucide/svelte/icons/plug";
  import Settings from "@lucide/svelte/icons/settings";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import User from "@lucide/svelte/icons/user";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar, Switch } from "@reintersect/ui";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { DOCKED_SIDEBAR_CLASS } from "$lib/components/ui/sidebar/pane";
  import SidebarSwap from "./SidebarSwap.svelte";
  import { afterNextPaint } from "./sidebarSwapNavigation.ts";

  interface Props {
    startInSettings?: boolean;
    docked?: boolean;
    reducedMotion?: boolean;
    pauseAtMs?: number;
    playbackRate?: number;
    busyMs?: number;
  }

  const {
    startInSettings = false,
    docked = true,
    reducedMotion,
    pauseAtMs,
    playbackRate,
    busyMs,
  }: Props = $props();

  const ROW_CLASS =
    "desktop:hover:bg-muted-foreground/25 desktop:data-[active=true]:bg-muted-foreground/25";
  const APP_ROWS = [
    { id: "home", title: m.sidebar_nav_home(), icon: House },
    { id: "activity", title: m.activity_title(), icon: Bell },
    { id: "drafts", title: m.common_labels_drafts(), icon: FileText },
  ];
  const CIRCLES = [
    { id: "product", glyph: "🌱", name: "Product" },
    { id: "design", glyph: "🎨", name: "Design" },
    { id: "engineering", glyph: "🔧", name: "Engineering" },
    { id: "launch", glyph: "🚀", name: "Launch week and the long tail of follow-ups" },
    { id: "general", glyph: "💬", name: "General" },
  ];
  const SETTINGS_GROUPS = [
    {
      id: "personal",
      name: m.common_labels_personal(),
      rows: [
        { id: "profile", title: m.common_labels_profile(), icon: User },
        { id: "notifications", title: m.common_labels_notifications(), icon: Bell },
        { id: "preferences", title: m.settings_user_nav_preferences(), icon: SlidersHorizontal },
        { id: "mcp", title: m.settings_user_nav_mcp(), icon: Plug },
      ],
    },
    {
      id: "workspace",
      name: m.common_labels_workspace(),
      rows: [
        { id: "workspace-profile", title: m.settings_user_nav_workspace_profile(), icon: Users },
        { id: "billing", title: m.common_labels_billing(), icon: CreditCard },
        { id: "members", title: m.common_labels_members(), icon: Users },
        { id: "invites", title: m.common_labels_invites(), icon: Mail },
      ],
    },
  ];
  const PAGE_ROWS = ["first", "second", "third", "fourth"];
  const BUSY_WORK = new Uint32Array(1024);

  let inSettings = $state(untrack(() => startInSettings));
  let frame = $state<HTMLElement | null>(null);

  const layerAnimations = (scope: HTMLElement) =>
    Array.from(scope.querySelectorAll("[data-sidebar-swap-layer]")).flatMap((layer) =>
      layer.getAnimations(),
    );

  watch(
    [() => inSettings, () => pauseAtMs, () => playbackRate],
    ([, atMs, rate]) => {
      const scope = frame;

      if ((atMs === undefined && rate === undefined) || scope === null) return;

      const frameId = requestAnimationFrame(() => {
        for (const animation of layerAnimations(scope)) {
          if (rate !== undefined) animation.playbackRate = rate;
          if (atMs === undefined) continue;

          animation.pause();
          animation.currentTime = atMs;
        }
      });

      return () => cancelAnimationFrame(frameId);
    },
    { lazy: true },
  );

  const occupyMainThread = (ms: number) => {
    const until = performance.now() + ms;

    while (performance.now() < until) {
      crypto.getRandomValues(BUSY_WORK);
    }
  };

  watch(
    () => inSettings,
    () => {
      if (busyMs === undefined) return;

      void afterNextPaint().then(() => occupyMainThread(busyMs));
    },
    { lazy: true },
  );
</script>

<Sidebar.Provider class="h-[36rem] min-h-0 overflow-hidden bg-background text-foreground">
  <div
    bind:this={frame}
    class="h-full w-72 shrink-0 border-r border-border"
    data-story-sidebar-frame=""
  >
    <SidebarSwap {inSettings} {docked} {reducedMotion}>
      {#snippet app()}
        <Sidebar.Root collapsible="none" class={DOCKED_SIDEBAR_CLASS}>
          <Sidebar.Header>
            <div class="flex items-center gap-2 p-2">
              <span class="size-6 shrink-0 rounded-md bg-muted" aria-hidden="true"></span>
              <span class="truncate font-medium">Acme workspace</span>
            </div>
          </Sidebar.Header>
          <Sidebar.Content>
            <Sidebar.Group>
              <Sidebar.GroupContent>
                <Sidebar.Menu>
                  {#each APP_ROWS as row (row.id)}
                    <Sidebar.MenuItem>
                      <Sidebar.MenuButton class={ROW_CLASS} isActive={row.id === "home"}>
                        <row.icon />
                        <span>{row.title}</span>
                      </Sidebar.MenuButton>
                    </Sidebar.MenuItem>
                  {/each}
                  <Sidebar.MenuItem>
                    <Sidebar.MenuButton class={ROW_CLASS} onclick={() => (inSettings = true)}>
                      <Settings />
                      <span>{m.common_labels_settings()}</span>
                    </Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                </Sidebar.Menu>
              </Sidebar.GroupContent>
            </Sidebar.Group>
            <Sidebar.Group>
              <Sidebar.GroupLabel class="font-semibold uppercase">
                {m.common_labels_circles()}
              </Sidebar.GroupLabel>
              <Sidebar.GroupContent>
                <Sidebar.Menu>
                  {#each CIRCLES as circle (circle.id)}
                    <Sidebar.MenuItem>
                      <Sidebar.MenuButton class={ROW_CLASS}>
                        <span class="flex size-4 items-center justify-center" aria-hidden="true">
                          {circle.glyph}
                        </span>
                        <span>{circle.name}</span>
                      </Sidebar.MenuButton>
                    </Sidebar.MenuItem>
                  {/each}
                </Sidebar.Menu>
              </Sidebar.GroupContent>
            </Sidebar.Group>
          </Sidebar.Content>
          <Sidebar.Footer>
            <div class="flex items-center gap-2 p-2">
              <span class="size-8 shrink-0 rounded-full bg-muted" aria-hidden="true"></span>
              <span class="truncate text-sm font-medium">Ada Okafor</span>
            </div>
          </Sidebar.Footer>
        </Sidebar.Root>
      {/snippet}
      {#snippet settings()}
        <Sidebar.Root collapsible="none" class={DOCKED_SIDEBAR_CLASS}>
          <Sidebar.Content>
            <button
              type="button"
              class="flex items-center gap-1 p-4 pb-2 text-sm text-muted-foreground transition-colors hover:text-primary"
              onclick={() => (inSettings = false)}
            >
              <ChevronLeft class="size-4" />
              <span>{m.common_actions_back_to_app()}</span>
            </button>
            {#each SETTINGS_GROUPS as group (group.id)}
              <Sidebar.Group>
                <Sidebar.GroupLabel class="font-semibold uppercase">
                  {group.name}
                </Sidebar.GroupLabel>
                <Sidebar.GroupContent>
                  <Sidebar.Menu>
                    {#each group.rows as row (row.id)}
                      <Sidebar.MenuItem>
                        <Sidebar.MenuButton class={ROW_CLASS} isActive={row.id === "profile"}>
                          <row.icon />
                          <span>{row.title}</span>
                        </Sidebar.MenuButton>
                      </Sidebar.MenuItem>
                    {/each}
                  </Sidebar.Menu>
                </Sidebar.GroupContent>
              </Sidebar.Group>
            {/each}
          </Sidebar.Content>
        </Sidebar.Root>
      {/snippet}
    </SidebarSwap>
  </div>
  <main class="flex h-full min-w-0 flex-1 flex-col bg-background" data-story-page="">
    <div class="flex h-12 shrink-0 items-center gap-3 border-b border-border/70 px-4">
      <h1 class="min-w-0 flex-1 truncate text-sm font-semibold">
        {inSettings ? m.common_labels_profile() : m.sidebar_nav_home()}
      </h1>
      <label for="sidebar-swap-story-toggle" class="text-sm text-muted-foreground">
        {m.common_labels_settings()}
      </label>
      <Switch id="sidebar-swap-story-toggle" class="shrink-0" bind:checked={inSettings} />
    </div>
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-3 p-6">
      {#each PAGE_ROWS as row (row)}
        <div class="h-16 rounded-md bg-muted/50"></div>
      {/each}
    </div>
  </main>
</Sidebar.Provider>
