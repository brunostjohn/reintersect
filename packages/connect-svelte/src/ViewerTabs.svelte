<script lang="ts">
  import type { ViewerChatTabs } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    tabs: ViewerChatTabs;
    class?: string;
  }

  const { tabs, class: className }: Props = $props();

  const items = $derived([
    { key: "chat", label: m.connect_viewer_tab_chat(), href: tabs.chatHref },
    {
      key: "conversations",
      label: m.connect_viewer_tab_conversations(),
      href: tabs.conversationsHref,
    },
  ]);
</script>

<nav
  class={cn("flex shrink-0 items-center gap-1", className)}
  aria-label={m.connect_viewer_tabs_label()}
  data-testid="connect-viewer-tabs"
>
  {#each items as item (item.key)}
    <a
      href={item.href}
      class={cn(
        "relative rounded-md px-2.5 py-1 text-[13px] font-medium leading-5 transition-colors after:absolute after:inset-x-0 after:-inset-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        item.key === tabs.current
          ? "bg-muted text-foreground"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
      aria-current={item.key === tabs.current ? "page" : undefined}
      data-testid="connect-viewer-tab-{item.key}"
    >
      {item.label}
    </a>
  {/each}
</nav>
