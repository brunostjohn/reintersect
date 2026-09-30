<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapListTarget, RecapListView, RecapPanelMode, RecapPaneProps } from "./types";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import { cn } from "@reintersect/ui/utils";
  import RecapToggle from "./RecapToggle.svelte";

  interface Props {
    view: RecapListView;
    mode: RecapPanelMode;
    waiting: boolean;
    transcriptTarget: RecapListTarget | null;
    chatTarget: RecapListTarget | null;
    onView: (view: RecapListView) => void;
    onClose: () => void;
    transcriptPane: Snippet<[RecapPaneProps]>;
    chatPane: Snippet<[RecapPaneProps]>;
  }

  const {
    view,
    mode,
    waiting,
    transcriptTarget,
    chatTarget,
    onView,
    onClose,
    transcriptPane,
    chatPane,
  }: Props = $props();

  const OPTIONS = [
    { value: "transcript" as const, label: m.calls_recap_transcript_label() },
    { value: "chat" as const, label: m.calls_recap_chat_label() },
  ];
</script>

<div class="flex shrink-0 items-center justify-between gap-3 pb-3">
  <RecapToggle
    label={m.calls_recap_show_label()}
    options={OPTIONS}
    value={view}
    onChange={onView}
  />
  <Button
    variant="ghost"
    size="icon"
    aria-label={m.calls_recap_panel_close()}
    class={cn(
      "shrink-0 rounded-full text-muted-foreground hover:text-foreground",
      mode === "sheet" ? "size-10" : "size-8",
    )}
    onclick={onClose}
  >
    <X class="size-4" />
  </Button>
</div>

<div class="flex min-h-0 flex-1 flex-col">
  {#if waiting}
    <p class="text-[13px] text-muted-foreground">{m.calls_recap_transcript_waiting()}</p>
  {:else if view === "chat"}
    {@render chatPane({ target: chatTarget })}
  {:else}
    {@render transcriptPane({ target: transcriptTarget })}
  {/if}
</div>
