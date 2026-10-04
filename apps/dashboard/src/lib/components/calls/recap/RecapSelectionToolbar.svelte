<script lang="ts">
  import type { RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
  import type { JSONContent } from "@tiptap/core";
  import type { RecapToolbarSelection } from "./recapQuote";
  import Copy from "@lucide/svelte/icons/copy";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import { m } from "@reintersect/copy/messages";
  import { writeClipboardPayload } from "@reintersect/tiptap-svelte";
  import {
    COMPACT_MENU_CONTENT_CLASS,
    COMPACT_MENU_ITEM_CLASS,
    cn,
    Popover,
    useIsPhone,
  } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { on } from "svelte/events";
  import { toast } from "svelte-sonner";
  import { isTranscriptClip, recapClipsClipboardPayload } from "./recapClipboard";
  import { connectRecapSelection, recapToolbarSelection } from "./recapQuote";

  interface Props {
    root: HTMLElement | undefined;
    clipOptions: () => RecapCopyOptions;
    historicalTranscript: boolean;
    onReply?: (node: JSONContent) => void;
  }

  const { root, clipOptions, historicalTranscript, onReply }: Props = $props();

  const ACTION_CLASS = cn(
    COMPACT_MENU_ITEM_CLASS,
    "cursor-pointer hover:bg-muted/50 hover:text-primary focus-visible:bg-muted/50 focus-visible:text-primary",
  );

  const isPhone = useIsPhone();

  let selection = $state.raw<RecapToolbarSelection | null>(null);

  const visible = $derived(selection !== null && !isPhone.current);
  const historicalTranscriptSelection = $derived(
    historicalTranscript && selection !== null && Array.some(selection.clips, isTranscriptClip),
  );
  const measurable = $derived.by(() => {
    const range = selection?.range;

    return range && { getBoundingClientRect: () => range.getBoundingClientRect() };
  });

  const read = (range: Range | null) =>
    range !== null && root?.contains(range.commonAncestorContainer) === true
      ? Option.getOrNull(recapToolbarSelection({ range, options: clipOptions() }))
      : null;

  const dismiss = () => {
    selection = null;
    document.getSelection()?.removeAllRanges();
  };

  const reply = () => {
    if (selection !== null && Option.isSome(selection.reply)) onReply?.(selection.reply.value);
    dismiss();
  };

  const copy = async ({ range, call, clips }: RecapToolbarSelection) => {
    try {
      await writeClipboardPayload(
        recapClipsClipboardPayload({ clips, call, text: range.toString(), historicalTranscript }),
      );
      toast.success(m.calls_recap_selection_quote_copied());
    } catch {
      toast.error(m.calls_recap_copy_failed());
    }
  };

  const copyQuote = () => {
    if (selection !== null) void copy(selection);
    dismiss();
  };

  $effect(() =>
    connectRecapSelection({
      document,
      onSelection: (range) => {
        selection = read(range);
      },
    }),
  );

  $effect(() => {
    const current = selection;

    if (current === null) return;

    return on(
      document,
      "scroll",
      (event) => {
        const scrolled = event.target instanceof Node ? event.target : null;

        if (scrolled?.contains(current.range.startContainer)) dismiss();
      },
      { capture: true, passive: true },
    );
  });
</script>

{#if visible && selection}
  <Popover.Root
    open
    onOpenChange={(open) => {
      if (!open) dismiss();
    }}
  >
    <Popover.Content
      customAnchor={measurable}
      side="top"
      sideOffset={8}
      trapFocus={false}
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
      onmousedown={(event: MouseEvent) => event.preventDefault()}
      aria-label={m.calls_recap_selection_toolbar_label()}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "flex min-w-0 items-center gap-0.5")}
    >
      {#if onReply && !historicalTranscriptSelection && Option.isSome(selection.reply)}
        <button type="button" class={ACTION_CLASS} onclick={reply}>
          <ReplyIcon class="mr-2" aria-hidden="true" />
          {m.calls_recap_selection_reply()}
        </button>
      {/if}
      <button type="button" class={ACTION_CLASS} onclick={copyQuote}>
        <Copy class="mr-2" aria-hidden="true" />
        {m.calls_recap_selection_copy()}
      </button>
    </Popover.Content>
  </Popover.Root>
{/if}
