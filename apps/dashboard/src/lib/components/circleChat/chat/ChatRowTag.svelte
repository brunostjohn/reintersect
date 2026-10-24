<script module lang="ts">
  const HOVER_REVEAL =
    "transition-[color,background-color,opacity] duration-150 [@media(hover:hover)]:opacity-0 group-hover/chat-row:opacity-100 group-has-[:focus-visible]/chat-row:opacity-100 group-has-[[data-state=open]]/chat-row:opacity-100";
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationLabel } from "$lib/components/circleChat/types";
  import type { ChatStructure } from "./chatStructure";
  import { cn } from "@reintersect/ui/utils";
  import { StatusChip, SwitchTag, showsStatus } from "$lib/components/circleChat/primitives";
  import { dissolve, materialise } from "./chatArrival";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    label: ConversationLabel;
    structure: ChatStructure;
    placement: "header" | "line";
    status?: boolean;
    live?: boolean;
    measure?: boolean;
    width?: number;
  }

  let {
    label,
    structure,
    placement,
    status = false,
    live = true,
    measure = false,
    width = $bindable(0),
  }: Props = $props();

  const interaction = useChatInteraction();

  const inline = $derived(structure === "inline");
  const topic = $derived(inline && placement === "header");
  const pressed = $derived(interaction.isFocused(label.conversationId));
  const hidden = $derived((structure === "quiet" || structure === "rail") && !pressed);

  const trackWidth: Attachment<HTMLElement> = (node) => {
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) width = entry.borderBoxSize[0]?.inlineSize ?? width;
    });

    observer.observe(node);
    return () => observer.disconnect();
  };
</script>

<span
  class={cn(
    "flex min-w-0 items-center gap-1.5",
    topic ? "flex-1 basis-0 origin-left" : "shrink origin-right",
    !topic && placement === "header" && "ml-auto",
    placement === "line" && "max-w-[40%]",
  )}
  {@attach measure ? trackWidth : undefined}
  in:materialise
  out:dissolve
  data-chat-tag={topic ? "topic" : placement}
>
  {#if topic}
    <span aria-hidden="true" class="shrink-0 text-xs text-muted-foreground/60">·</span>
  {/if}

  <SwitchTag
    {label}
    variant={inline ? "inline" : "chip"}
    class={hidden ? HOVER_REVEAL : undefined}
    {pressed}
    onselect={() => interaction.toggleFocus(label.conversationId, "tag")}
    onpreview={(previewing) => interaction.preview(label.conversationId, previewing)}
  />

  {#if inline && status && showsStatus(label.status)}
    <StatusChip
      status={label.status}
      size="line"
      {live}
      labelClass="sr-only"
      class="shrink-0"
      onjump={interaction.jumpToMessage}
    />
  {/if}
</span>
