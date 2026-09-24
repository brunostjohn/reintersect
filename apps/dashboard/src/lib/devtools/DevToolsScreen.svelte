<script lang="ts">
  import type { Component } from "svelte";
  import X from "@lucide/svelte/icons/x";
  import { cn, Separator, Tooltip } from "@reintersect/ui";
  import { PersistedState } from "runed";
  import { page } from "$app/state";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import AgentsDevToolsPanel from "$lib/devtools/AgentsDevToolsPanel.svelte";
  import CronsDevToolsPanel from "$lib/devtools/CronsDevToolsPanel.svelte";
  import { devToolsStore } from "$lib/devtools/devToolsStore.svelte";
  import MessagesDevToolsPanel from "$lib/devtools/MessagesDevToolsPanel.svelte";
  import NotificationsDevToolsPanel from "$lib/devtools/NotificationsDevToolsPanel.svelte";
  import PostsDevToolsPanel from "$lib/devtools/PostsDevToolsPanel.svelte";
  import QueuesDevToolsPanel from "$lib/devtools/QueuesDevToolsPanel.svelte";
  import TanstackDevToolsPanel from "$lib/devtools/TanstackDevToolsPanel.svelte";
  import TypingIndicatorsDevToolsPanel from "$lib/devtools/TypingIndicatorsDevToolsPanel.svelte";
  import TypingIndicatorsDevToolsRuntime from "$lib/devtools/TypingIndicatorsDevToolsRuntime.svelte";
  import ZeroDevTools from "$lib/devtools/ZeroDevTools.svelte";

  type ToolKey =
    | "agents"
    | "crons"
    | "messages"
    | "notifications"
    | "posts"
    | "queues"
    | "tanstack"
    | "typingIndicators"
    | "zero";

  interface ToolOption {
    label: string;
    component: Component;
    condition?: () => boolean;
    conditionFailedMessage?: string;
  }

  const TOOL_KEYS: readonly ToolKey[] = [
    "tanstack",
    "agents",
    "messages",
    "posts",
    "notifications",
    "queues",
    "crons",
    "typingIndicators",
    "zero",
  ];

  const TOOLS_OPTIONS: Record<ToolKey, ToolOption> = {
    tanstack: {
      label: "TanStack Query",
      component: TanstackDevToolsPanel,
    },
    agents: {
      label: "Agents",
      component: AgentsDevToolsPanel,
      condition: () => page.route.id?.startsWith("/(app)") ?? false,
      conditionFailedMessage: "This tool is only available on the app group",
    },
    messages: {
      label: "Messages",
      component: MessagesDevToolsPanel,
      condition: () => page.route.id?.startsWith("/(app)/people/[id]") ?? false,
      conditionFailedMessage: "This tool is only available on the people page",
    },
    posts: {
      label: "Posts",
      component: PostsDevToolsPanel,
      condition: () => page.route.id?.startsWith("/(app)") ?? false,
      conditionFailedMessage: "This tool is only available in the app.",
    },
    notifications: {
      label: "Notifications",
      component: NotificationsDevToolsPanel,
      condition: () => page.route.id?.startsWith("/(app)") ?? false,
      conditionFailedMessage: "This tool is only available on the app group",
    },
    queues: {
      label: "Queues",
      component: QueuesDevToolsPanel,
    },
    crons: {
      label: "Crons",
      component: CronsDevToolsPanel,
    },
    typingIndicators: {
      label: "Typing indicators",
      component: TypingIndicatorsDevToolsPanel,
      condition: () => page.route.id?.startsWith("/(app)") ?? false,
      conditionFailedMessage: "This tool is only available on the app group",
    },
    zero: {
      label: "Zero",
      component: ZeroDevTools,
      condition: () => page.route.id?.startsWith("/(app)") ?? false,
      conditionFailedMessage: "This tool is only available on the app group",
    },
  };

  let containerRef = $state<HTMLDivElement | null>(null);

  let originalWidth = 0;
  let originalHeight = 0;
  let originalX = 0;
  let originalY = 0;
  let originalMouseX = 0;
  let originalMouseY = 0;

  const handleMouseDown = (e: MouseEvent) => {
    if (!containerRef) return;

    e.preventDefault();

    originalWidth = parseFloat(
      getComputedStyle(containerRef, null).getPropertyValue("width").replace("px", ""),
    );
    originalHeight = parseFloat(
      getComputedStyle(containerRef, null).getPropertyValue("height").replace("px", ""),
    );
    originalX = containerRef.getBoundingClientRect().left;
    originalY = containerRef.getBoundingClientRect().top;
    originalMouseX = e.pageX;
    originalMouseY = e.pageY;

    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResize);
  };

  const resize = (e: MouseEvent) => {
    if (!containerRef) return;

    const newHeight = originalHeight - (e.pageY - originalMouseY);

    if (newHeight > 20) {
      containerRef.style.height = `${newHeight}px`;
    }
  };

  const stopResize = () => {
    window.removeEventListener("mousemove", resize);
    window.removeEventListener("mouseup", stopResize);
  };

  const selectedTool = new PersistedState<keyof typeof TOOLS_OPTIONS>(
    "reintersect::devtools::selectedTool",
    "tanstack",
    {
      storage: "session",
    },
  );

  const selectedToolKey = $derived(
    Object.hasOwn(TOOLS_OPTIONS, selectedTool.current) ? selectedTool.current : "tanstack",
  );
  const selectedToolOption = $derived(TOOLS_OPTIONS[selectedToolKey]);
  const SelectedToolComponent = $derived(selectedToolOption.component);
  const selectedToolAvailable = $derived(selectedToolOption.condition?.() ?? true);
</script>

{#if page.route.id?.startsWith("/(app)")}
  <TypingIndicatorsDevToolsRuntime />
{/if}

{#if devToolsStore.open}
  <div
    class="fixed bottom-0 left-0 right-0 z-[9999999999] hidden min-h-[200px] w-full min-w-full flex-col items-stretch overflow-hidden bg-background lg:flex"
    bind:this={containerRef}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="h-0.5 min-h-0.5 w-full cursor-cell bg-border transition-colors duration-300 hover:bg-muted-foreground"
      onmousedown={handleMouseDown}
    ></div>
    <div class="flex h-full min-h-full w-full flex-1 flex-row items-stretch">
      <div class="max-h-full w-1/4 overflow-y-auto border-r-2 border-border p-2">
        <div class="mb-4 ml-2 mt-2 flex flex-row items-center gap-2">
          <LogoOnly class="size-6" />
          <p class="text-lg font-medium">Reintersect Dev Tools</p>
        </div>
        <Separator />
        <div class="mt-2 flex flex-col gap-2">
          {#each TOOL_KEYS as key (key)}
            {@const value = TOOLS_OPTIONS[key]}
            {#snippet btn({
              props,
              disabled,
            }: { props?: Record<string, unknown>; disabled?: boolean } = {})}
              <button
                {...props}
                type="button"
                class={cn(
                  "w-full rounded-md px-2 py-1 text-left transition-colors duration-300",
                  !disabled && "hover:bg-muted",
                  disabled && "cursor-not-allowed opacity-50"
                )}
                class:bg-muted={selectedToolKey === key}
                onclick={() => (selectedTool.current = key)}
                disabled={disabled ?? false}
              >
                {value.label}
              </button>
            {/snippet}
            {#if value.condition?.() ?? true}
              {@render btn()}
            {:else}
              <Tooltip.Root>
                <Tooltip.Trigger>
                  {#snippet child({ props })}
                    {@render btn({ props, disabled: true })}
                  {/snippet}
                </Tooltip.Trigger>
                <Tooltip.Content>{value.conditionFailedMessage}</Tooltip.Content>
              </Tooltip.Root>
            {/if}
          {/each}
        </div>
      </div>
      <div class="relative max-h-full w-3/4 overflow-hidden p-2">
        <button
          type="button"
          class="absolute right-2 top-2 z-[9999999999] size-6 rounded-full bg-background/50 p-1 transition-colors duration-300 hover:bg-muted"
          onclick={() => (devToolsStore.open = false)}
        >
          <X class="size-4" />
        </button>
        {#if selectedToolAvailable}
          <SelectedToolComponent />
        {:else}
          <p class="p-4 text-sm text-muted-foreground">
            {selectedToolOption.conditionFailedMessage}
          </p>
        {/if}
      </div>
    </div>
  </div>
{/if}
