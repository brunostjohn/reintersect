<script module lang="ts">
  export type ConversationLabelVariant = "rule" | "quiet";
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationLabel } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useRowInteractive } from "$lib/hooks";
  import DividerLine from "./DividerLine.svelte";
  import StatusChip from "./StatusChip.svelte";
  import { showsStatus } from "./statusLabel";

  interface Props {
    label: ConversationLabel;
    variant?: ConversationLabelVariant;
    focused?: boolean;
    class?: string;
    onopen?: (event: MouseEvent) => void;
    onjump?: (messageId: string) => void;
  }

  const {
    label,
    variant = "rule",
    focused = false,
    class: className,
    onopen,
    onjump,
  }: Props = $props();

  let lineElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => lineElement);

  const trackLine: Attachment<HTMLElement> = (node) => {
    lineElement = node;
    return () => {
      lineElement = null;
    };
  };

  const machine = $derived(label.titleSource === "machine");
  const quiet = $derived(variant === "quiet");
  const statusShown = $derived(showsStatus(label.status));
  const titleTone = $derived.by(() => {
    if (focused) return "text-foreground";

    return machine ? "text-muted-foreground" : "text-foreground/80";
  });
</script>

<DividerLine
  rule={!quiet}
  ruleClass={cn("transition-colors", focused ? "bg-foreground/25" : "group-hover/label:bg-border")}
  class={cn("group/label @container/label relative", className)}
  data-conversation-label={label.conversationId}
  data-focused={focused ? "" : undefined}
  data-variant={variant}
  {@attach trackLine}
>
  {#if machine}
    <span class="sr-only">{m.circle_chat_machine_written()}</span>
  {/if}

  <a
    href={label.href}
    class={cn(
      "min-w-0 truncate rounded-sm font-medium transition-colors after:absolute after:inset-0 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      titleTone,
    )}
    aria-label={m.circle_chat_label_open({ title: label.title })}
    data-sveltekit-preload-data={onopen === undefined ? undefined : "off"}
    onclick={onopen}
  >
    {label.title}
  </a>

  {#if !quiet && statusShown}
    <span aria-hidden="true" class="shrink-0 text-muted-foreground/60">·</span>
  {/if}

  <StatusChip
    status={label.status}
    size="line"
    live={interactive.ready}
    class="relative z-10 max-w-[50%] shrink-0"
    labelClass={quiet ? "sr-only" : "[@container_label_(max-width:22rem)]:sr-only"}
    {onjump}
  />
</DividerLine>
