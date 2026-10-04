<script lang="ts">
  import type { CallChatMessage, CallViewerKind } from "$lib/components/calls/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { Button, cn } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import TileAvatar from "$lib/components/calls/stage/TileAvatar.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import CallChatReactions from "./CallChatReactions.svelte";
  import CallEmojiPicker from "./CallEmojiPicker.svelte";
  import { withoutMentions } from "./callChatContent";
  import { longPress } from "./longPress";

  interface Props {
    message: CallChatMessage;
    viewer: CallViewerKind;
    selfIdentity: string;
    showHeader: boolean;
    quotable?: boolean;
    teamId?: string | null;
    onRetry: (id: string) => void;
    onReact: (messageId: string, emoji: string) => void;
  }

  const {
    message,
    viewer,
    selfIdentity,
    showHeader,
    quotable = false,
    teamId = null,
    onRetry,
    onReact,
  }: Props = $props();

  const circleWritable = useCircleWritable();

  let pickerOpen = $state(false);
  let holding = $state(false);
  let article = $state<HTMLElement>();

  const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

  const time = $derived(TIME_FORMAT.format(message.createdAt));
  const datetime = $derived(new Date(message.createdAt).toISOString());
  const content = $derived(viewer === "member" ? message.body : withoutMentions(message.body));
  const author = $derived({
    identity: message.kind === "guest" ? `guest:${message.participantId}` : message.participantId,
    name: message.name,
    kind: message.kind,
    memberId: message.memberId,
    image: message.image,
    imageSrcset: buildAvatarSrcset({
      image: message.image,
      imageTransformedAt: message.imageTransformedAt,
    }),
  });
  const persisted = $derived(message.pending !== true && message.failed !== true);
  const canReact = $derived(circleWritable.current && persisted);
  const anchored = $derived(quotable && persisted);

  const react = (emoji: string) => onReact(message.id, emoji);

  const reactWithPick = (pick: EmojiPick) => react(reactionKeyForPick(pick));

  const selectingInside = () => {
    const selection = article?.ownerDocument.getSelection();

    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;

    return article?.contains(selection.getRangeAt(0).commonAncestorContainer) === true;
  };

  const hold = () => {
    holding = canReact;
  };

  const release = () => {
    holding = false;
    window.setTimeout(() => {
      if (canReact && !selectingInside()) pickerOpen = true;
    }, 0);
  };
</script>

<article
  bind:this={article}
  {@attach longPress(hold, release)}
  data-recap-message={anchored ? message.id : undefined}
  aria-label={m.calls_panel_chat_message_label({ name: message.name, time })}
  class={cn(
    "group relative flex gap-2.5 px-3 transition-colors duration-150",
    showHeader ? "pt-3" : "pt-0.5",
    holding && "bg-muted/60",
  )}
>
  <div class="w-7 shrink-0">
    {#if showHeader}
      <TileAvatar participant={author} sizes="28px" class="mt-0.5 size-7" />
    {:else}
      <time
        {datetime}
        class="block pt-[3px] text-right text-[10px] leading-4 text-muted-foreground tabular-nums opacity-0 transition-opacity group-hover:opacity-100"
      >
        {time}
      </time>
    {/if}
  </div>

  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    {#if showHeader}
      <div class="flex items-baseline gap-2">
        <span class="truncate text-[13px] font-medium">{message.name}</span>
        <time {datetime} class="shrink-0 text-[11px] text-muted-foreground tabular-nums">
          {time}
        </time>
      </div>
    {/if}

    <MaybeStaticContent
      {content}
      type="comments"
      config={READ_ONLY_RICH_TEXT_CONFIG}
      memoKey={`${message.id}:${viewer}`}
      data-anchor-kind={anchored ? "callMessage" : undefined}
      data-anchor-id={anchored ? message.id : undefined}
      class={cn(
        "min-w-0 break-words text-sm transition-opacity",
        message.pending === true && "opacity-60",
      )}
    />

    <CallChatReactions
      reactions={message.reactions}
      {selfIdentity}
      onToggle={canReact ? react : undefined}
      class="pt-1"
    />

    {#if message.failed === true && message.refusedReason === "quote"}
      <p class="text-[11px] text-destructive dark:text-red-400" role="alert">
        {m.calls_panel_chat_quote_stale()}
      </p>
    {:else if message.failed === true}
      <p class="text-[11px] text-destructive dark:text-red-400" role="alert">
        {m.calls_panel_chat_send_failed()}
        <button
          type="button"
          class="font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => onRetry(message.id)}
        >
          {m.calls_panel_chat_retry()}
        </button>
      </p>
    {/if}
  </div>

  {#if canReact}
    <CallEmojiPicker
      bind:open={pickerOpen}
      {viewer}
      surface="reaction"
      {teamId}
      onPick={reactWithPick}
    >
      {#snippet trigger(props)}
        <Button
          {...props}
          variant="outline"
          size="icon"
          aria-label={m.common_actions_add_reaction()}
          class={cn(
            "absolute right-2 size-7 rounded-full bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100",
            showHeader ? "top-2" : "-top-1",
            pickerOpen && "opacity-100",
          )}
        >
          <SmilePlus class="size-3.5" />
        </Button>
      {/snippet}
    </CallEmojiPicker>
  {/if}
</article>
