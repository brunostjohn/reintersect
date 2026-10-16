<script lang="ts">
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import { m } from "@reintersect/copy/messages";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { cn } from "@reintersect/ui/utils";
  import AppMentionMark from "./AppMentionMark.svelte";
  import { useMentionDataAdapter } from "./dataAdapter";
  import { normalizeMentionType } from "./mentionType";
  import PostMentionChip from "./PostMentionChip.svelte";

  interface Props {
    id: string | null;
    text?: string | null;
    itemType?: string | null;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, text, itemType, emoji, contextLabel, class: className }: Props = $props();

  const data = useMentionDataAdapter();
  const type = $derived(normalizeMentionType(itemType));
  const label = $derived(text ?? id ?? "");
  const glyph = $derived(emoji ?? "#");
  const isSelf = $derived(
    type === "person" && data?.selfMemberId !== undefined && id === data.selfMemberId,
  );
  const accessibleLabel = $derived.by(() => {
    if (type === "agentConversation") return m.mentions_static_agent_conversation_label({ label });
    if (type !== "post") return;
    if (contextLabel) return m.mentions_static_post_with_context_label({ contextLabel, label });
    return m.mentions_static_post_label({ label });
  });
</script>

<a
  data-type="mention"
  data-id={id}
  data-text={label}
  data-mention-type={itemType ?? "unknown"}
  data-mention-id={id}
  data-mention-emoji={emoji ?? undefined}
  data-mention-context={contextLabel ?? undefined}
  href={undefined}
  draggable="false"
  class={cn(
    "mention-chip notiptap inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border px-1.5 align-middle -translate-y-[0.1em] font-normal leading-[inherit] no-underline decoration-transparent",
    isSelf
      ? "border-brand-500/35 bg-brand-500/15 text-brand-800 dark:border-brand-400/40 dark:bg-brand-400/20 dark:text-brand-200"
      : "border-border/80 bg-muted/80 text-foreground/85",
    className,
  )}
>
  {#if type === "person"}
    <span class="relative flex size-3.5 shrink-0 overflow-hidden rounded-full">
      <span class="flex size-full items-center justify-center bg-muted"></span>
    </span>
  {:else if type === "unknown"}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center rounded-md bg-muted text-[0.65em] font-semibold text-muted-foreground"
      >?</span
    >
  {:else if type === "post"}
    <PostMentionChip emoji={glyph} title={label} accessibleLabel={accessibleLabel ?? label} />
  {:else if type === "agentConversation"}
    <BlobatarAvatar id={id ?? ""} class="size-3.5 shrink-0" />
  {:else if type === "reintersect"}
    <ReintersectMark class="size-3.5 shrink-0" />
  {:else if type === "app"}
    <AppMentionMark installId={id ?? ""} size="chip" />
  {:else}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center bg-transparent text-[0.9em] leading-none"
      >{glyph}</span
    >
  {/if}
  {#if type !== "post"}
    <span class="truncate no-underline decoration-transparent">{label}</span>
  {/if}
  {#if type === "unknown"}
    <span class="flex size-3 shrink-0 items-center justify-center text-muted-foreground">
      <CircleHelp class="size-3" aria-hidden="true" />
    </span>
  {/if}
</a>
