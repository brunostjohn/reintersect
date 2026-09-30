<script lang="ts">
  import type { RecapPerson } from "@reintersect/recap-svelte";
  import type {
    RecapCopyOptions,
    RecapTranscriptSelection,
  } from "@reintersect/recap-svelte/clipboard";
  import type { CallTranscriptSegment } from "$lib/components/calls/block/types";
  import type { CallQuoteDraft } from "$lib/components/teams/postView/quoteHandoff";
  import Copy from "@lucide/svelte/icons/copy";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import { m } from "@reintersect/copy/messages";
  import { recapClipOfRange } from "@reintersect/recap-svelte/clipboard";
  import { callClipHtml } from "@reintersect/tiptap/isomorphic";
  import { writeClipboardPayload } from "@reintersect/tiptap-svelte";
  import {
    COMPACT_MENU_CONTENT_CLASS,
    COMPACT_MENU_ITEM_CLASS,
    cn,
    Popover,
    useIsPhone,
  } from "@reintersect/ui";
  import { Option } from "effect";
  import { on } from "svelte/events";
  import { toast } from "svelte-sonner";
  import { connectRecapSelection, recapQuoteDraft } from "./recapQuote";

  interface Props {
    callId: string;
    postId: string;
    timelineOriginMs: number;
    segments: readonly CallTranscriptSegment[];
    people: ReadonlyMap<string, RecapPerson>;
    clipOptions: () => RecapCopyOptions;
    onReply: (draft: CallQuoteDraft) => void;
  }

  const { callId, postId, timelineOriginMs, segments, people, clipOptions, onReply }: Props =
    $props();

  const ACTION_CLASS = cn(
    COMPACT_MENU_ITEM_CLASS,
    "cursor-pointer hover:bg-muted/50 hover:text-primary focus-visible:bg-muted/50 focus-visible:text-primary",
  );

  const isPhone = useIsPhone();

  let selection = $state.raw<RecapTranscriptSelection | null>(null);

  const draft = $derived(
    selection === null
      ? Option.none()
      : recapQuoteDraft({
          slices: selection.slices,
          segments,
          people,
          callId,
          postId,
          timelineOriginMs,
        }),
  );
  const visible = $derived(selection !== null && !isPhone.current && Option.isSome(draft));
  const measurable = $derived.by(() => {
    const range = selection?.range;

    return range && { getBoundingClientRect: () => range.getBoundingClientRect() };
  });

  const dismiss = () => {
    selection = null;
    document.getSelection()?.removeAllRanges();
  };

  const reply = () => {
    if (Option.isSome(draft)) onReply(draft.value);
    dismiss();
  };

  const copy = async (range: Range) => {
    const text = range.toString();
    const clip = recapClipOfRange({ range, text, options: clipOptions() });

    if (Option.isNone(clip)) {
      toast.error(m.calls_recap_copy_failed());
      return;
    }

    try {
      await writeClipboardPayload({ html: callClipHtml(clip.value), text });
      toast.success(m.calls_recap_selection_quote_copied());
    } catch {
      toast.error(m.calls_recap_copy_failed());
    }
  };

  const copyQuote = () => {
    if (selection !== null && Option.isSome(draft)) void copy(selection.range);
    dismiss();
  };

  $effect(() =>
    connectRecapSelection({
      document,
      onSelection: (next) => {
        selection = next;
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
      <button type="button" class={ACTION_CLASS} onclick={reply}>
        <ReplyIcon class="mr-2" aria-hidden="true" />
        {m.calls_recap_selection_reply()}
      </button>
      <button type="button" class={ACTION_CLASS} onclick={copyQuote}>
        <Copy class="mr-2" aria-hidden="true" />
        {m.calls_recap_selection_copy()}
      </button>
    </Popover.Content>
  </Popover.Root>
{/if}
