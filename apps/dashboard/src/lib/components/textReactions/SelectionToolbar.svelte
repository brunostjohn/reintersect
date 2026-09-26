<script lang="ts">
  import type { CurrentSelectionAnchor } from "./selectionAnchor.svelte";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { textAnchorKey } from "@reintersect/tiptap/isomorphic";
  import { buildClipboardPayload, writeClipboardPayload } from "@reintersect/tiptap-svelte";
  import {
    COMPACT_MENU_CONTENT_CLASS,
    COMPACT_MENU_ITEM_CLASS,
    cn,
    Popover,
    useIsPhone,
  } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { on } from "svelte/events";
  import { analytics } from "$lib/analytics";
  import { useQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { standardErrorHandlerFactory } from "$lib/utils";
  import { buildQuoteFromSelection, quoteComposerTarget } from "./quoteFromSelection";
  import { useSelectionAnchor } from "./selectionAnchor.svelte";

  const selectionAnchor = useSelectionAnchor();
  const quoteComposer = useQuoteComposer();
  const isPhone = useIsPhone();

  const createPostReaction = useZeroMutation(() => ({
    mutator: mutators.postReaction.create,
    errorMessage: m.text_reactions_add_failed(),
  }));
  const createCommentReaction = useZeroMutation(() => ({
    mutator: mutators.commentReaction.create,
    errorMessage: m.text_reactions_add_failed(),
  }));

  const current = $derived(selectionAnchor?.current ?? null);
  const pickerRequested = $derived(selectionAnchor?.pickerRequested ?? false);
  const measurable = $derived(
    current && { getBoundingClientRect: () => current.own.range.getBoundingClientRect() },
  );
  const canUseOwn = $derived(
    current?.magnetic != null && current.magnetic.key !== textAnchorKey(current.own.anchor),
  );

  let copiedAnchor = $state.raw<CurrentSelectionAnchor | null>(null);
  const copied = $derived(copiedAnchor !== null && copiedAnchor === current);

  const ACTION_CLASS = cn(
    COMPACT_MENU_ITEM_CLASS,
    "cursor-pointer hover:bg-muted/50 hover:text-primary focus-visible:bg-muted/50 focus-visible:text-primary",
  );
  const SNAP_TOGGLE_CLASS =
    "cursor-pointer rounded-md px-1.5 py-0.5 font-medium text-primary/80 outline-none transition-colors hover:bg-muted/50 hover:text-primary focus-visible:bg-muted/50 focus-visible:text-primary max-md:min-h-10 max-md:px-3";

  const handleCopyError = standardErrorHandlerFactory(m.text_reactions_copy_failed());

  const dismissSelection = () => {
    selectionAnchor?.clear();
    document.getSelection()?.removeAllRanges();
  };

  const handleReactionSelect = (emoji: string) => {
    if (!(current && selectionAnchor)) return;

    const source = selectionAnchor.pickerSource ?? "selection_toolbar";
    const { target, anchor, snap } = current;
    const reaction = { emoji, id: createId(), createdAt: Date.now(), anchor };

    if (target.kind === "post") {
      analytics.capture("post_reaction_selected", {
        action: "add",
        emoji,
        post_id: target.id,
        target_circle_id: target.teamId,
        source,
        snap,
      });
      void createPostReaction.mutate({ ...reaction, postId: target.id });
    } else {
      analytics.capture("comment_reaction_selected", {
        action: "add",
        emoji,
        comment_id: target.id,
        post_id: target.postId,
        target_circle_id: target.teamId,
        source,
        snap,
      });
      void createCommentReaction.mutate({ ...reaction, commentId: target.id });
    }
    dismissSelection();
  };

  const handleReply = () => {
    if (!(current && quoteComposer)) return;

    quoteComposer.insertQuote(
      quoteComposerTarget(current.target),
      buildQuoteFromSelection({ current, type: "comments" }),
    );
    dismissSelection();
  };

  const handleCopy = async () => {
    const copying = current;
    if (!copying) return;

    const { target, anchor } = copying;
    const payload = buildClipboardPayload({
      ranges: [copying.range],
      container: copying.container,
      plainText: copying.text,
      provenance: { source: { kind: target.kind, id: target.id }, anchor },
    });
    try {
      await (payload
        ? writeClipboardPayload(payload)
        : navigator.clipboard.writeText(copying.text));
      copiedAnchor = copying;
    } catch (error) {
      handleCopyError(error);
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!(open || pickerRequested)) selectionAnchor?.clear();
  };

  $effect(() => {
    if (!current || pickerRequested) return;

    const { container } = current;
    return on(
      document,
      "scroll",
      (event) => {
        const scrolled = event.target;
        if (scrolled === document || (scrolled instanceof Node && scrolled.contains(container))) {
          selectionAnchor?.clear();
        }
      },
      { capture: true, passive: true },
    );
  });
</script>

{#snippet pickerTrigger()}
  <span class="sr-only">{m.text_reactions_picker_trigger_label()}</span>
{/snippet}

{#if current && selectionAnchor}
  {#if isPhone.current}
    {#if pickerRequested}
      <ReactionPicker
        bind:open={() => pickerRequested, (open) => selectionAnchor.setPickerOpen(open)}
        teamId={current.target.teamId}
        onReactionSelect={handleReactionSelect}
        children={pickerTrigger}
      />
    {/if}
  {:else}
    <Popover.Root open onOpenChange={handleOpenChange}>
      <Popover.Content
        customAnchor={measurable}
        side="top"
        sideOffset={8}
        trapFocus={false}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onmousedown={(event: MouseEvent) => event.preventDefault()}
        aria-label={m.text_reactions_toolbar_label()}
        class={cn(COMPACT_MENU_CONTENT_CLASS, "flex min-w-0 flex-col")}
      >
        <div class="flex items-center gap-0.5">
          <ReactionPicker
            bind:open={() => pickerRequested, (open) => selectionAnchor.setPickerOpen(open)}
            teamId={current.target.teamId}
            onReactionSelect={handleReactionSelect}
          >
            <Popover.Trigger
              class={ACTION_CLASS}
              aria-label={m.text_reactions_toolbar_react_label()}
            >
              <SmilePlus class="mr-2" aria-hidden="true" />
              {m.text_reactions_toolbar_react()}
            </Popover.Trigger>
          </ReactionPicker>
          {#if quoteComposer}
            <button
              type="button"
              class={ACTION_CLASS}
              aria-label={m.text_reactions_toolbar_reply_label()}
              onclick={handleReply}
            >
              <ReplyIcon class="mr-2" aria-hidden="true" />
              {m.common_actions_reply()}
            </button>
          {/if}
          <button
            type="button"
            class={ACTION_CLASS}
            aria-label={copied
            ? m.text_reactions_toolbar_copied_label()
            : m.text_reactions_toolbar_copy_label()}
            onclick={() => void handleCopy()}
          >
            {#if copied}
              <Check class="mr-2" aria-hidden="true" />
              {m.common_status_copied()}
            {:else}
              <Copy class="mr-2" aria-hidden="true" />
              {m.common_actions_copy()}
            {/if}
          </button>
        </div>
        {#if canUseOwn}
          <div
            class="mt-1 flex items-center justify-between gap-3 border-t border-card-foreground/10 pl-2 pt-1 text-xs leading-5 text-muted-foreground"
          >
            {#if current.useOwn}
              <button
                type="button"
                class={SNAP_TOGGLE_CLASS}
                onclick={() => selectionAnchor.useOwnSelection(false)}
              >
                {m.text_reactions_toolbar_use_highlight()}
              </button>
            {:else}
              <span>{m.text_reactions_toolbar_joining()}</span>
              <button
                type="button"
                class={SNAP_TOGGLE_CLASS}
                onclick={() => selectionAnchor.useOwnSelection(true)}
              >
                {m.text_reactions_toolbar_use_own()}
              </button>
            {/if}
          </div>
        {/if}
      </Popover.Content>
    </Popover.Root>
  {/if}
{/if}
