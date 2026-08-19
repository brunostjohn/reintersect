<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import type { queries } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import Send from "@lucide/svelte/icons/send";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import X from "@lucide/svelte/icons/x";
  import { Tiptap } from "@reintersect/tiptap-svelte";
  import { Button, Dialog, Popover, ScrollArea } from "@reintersect/ui";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import TeamSelector from "$lib/components/composer/TeamSelector.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    mobile: boolean;
    keyboardInset: number;
    titleEditor: TiptapController;
    contentEditor: TiptapController;
    circles: NonNullable<QueryResultType<typeof queries.circles.myCircles>>;
    selectedCircleId: string | null;
    onCircleSelect: (circleId: string) => void;
    primaryLabel: string;
    primaryDisabled: boolean;
    primaryPending: boolean;
    onPrimary: () => void;
    belowEditors?: Snippet;
    headerEnd?: Snippet;
  }

  const {
    mobile,
    keyboardInset,
    titleEditor,
    contentEditor,
    circles,
    selectedCircleId,
    onCircleSelect,
    primaryLabel,
    primaryDisabled,
    primaryPending,
    onPrimary,
    belowEditors,
    headerEnd,
  }: Props = $props();

  let emojiPickerOpen = $state(false);
  let teamSelectorRef: ReturnType<typeof TeamSelector> | null = $state(null);

  export const focusCircleSelector = () => teamSelectorRef?.focus();

  const handleAttachFile = () => {
    contentEditor.editor.commands.attachFile();
  };

  const handleEmojiSelect = ({ skins: [{ native }] }: Emoji) => {
    contentEditor.editor.chain().focus().insertContent(native).run();
    emojiPickerOpen = false;
  };

  // biome-ignore lint/correctness/noUnusedVariables: attached via {@attach submitHotkey} in the editors snippet
  const submitHotkey = createHotkeyAttachment("Mod+Enter", () => onPrimary());
</script>

{#if mobile}
  <div
    class="pointer-events-none absolute left-0 right-4 top-0 z-20 h-[calc(env(safe-area-inset-top)+5.5rem)] bg-gradient-to-b from-background/80 via-background/35 to-background/0 backdrop-blur-[2px] [-webkit-mask-image:linear-gradient(to_bottom,black_0%,black_62%,transparent_100%)] [mask-image:linear-gradient(to_bottom,black_0%,black_62%,transparent_100%)]"
  >
    <Dialog.Title class="sr-only">New conversation</Dialog.Title>
    <div
      class="pointer-events-auto relative flex min-w-0 items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+1rem)]"
    >
      <Dialog.Close
        class="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-input bg-background text-muted-foreground transition-colors [-webkit-tap-highlight-color:transparent] hover:bg-accent hover:text-foreground active:bg-muted"
        aria-label="Close composer"
      >
        <X class="size-5" />
      </Dialog.Close>
      <div class="absolute left-1/2 max-w-[calc(100vw-8rem)] -translate-x-1/2">
        {@render teamSelector(true)}
      </div>
      {@render primaryButton(true)}
    </div>
  </div>
  <div
    class="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+5rem)]"
    style={`padding-bottom: calc(env(safe-area-inset-bottom) + 1.5rem + ${keyboardInset}px);`}
  >
    {@render editors(true)}
  </div>
{:else}
  <div class="flex max-h-[calc(100dvh-3.5rem)] min-h-0 min-w-0 flex-col gap-2 overflow-y-auto">
    {@render editors(false)}
  </div>
{/if}

{#snippet editors(isMobile: boolean)}
  {#if !isMobile}
    <div class="flex min-h-9 w-full items-center gap-2">
      <div class="min-w-0 max-w-full">
        {@render teamSelector(false)}
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-1">
        {@render headerEnd?.()}
        <Dialog.Close
          class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Close composer"
        >
          <X class="size-4" />
        </Dialog.Close>
      </div>
    </div>
  {/if}

  <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
  <div
    class="flex w-full min-w-0 flex-col overflow-x-hidden"
    class:mb-4={isMobile}
    class:mb-2={!isMobile}
    {@attach submitHotkey}
  >
    <div>
      <Tiptap
        {...testIdProps("titleEditor")}
        controller={titleEditor}
        class={isMobile ? "mb-3 pl-3 text-xl font-semibold" : "mb-4 pl-2 text-xl font-semibold"}
        fuckYourPadding
      />
    </div>

    {#if isMobile}
      <Tiptap
        {...testIdProps("contentEditor")}
        controller={contentEditor}
        class="w-full min-w-0 flex-1 pl-3 pr-5 [flex-basis:max-content]"
        fuckYourPadding
      />
    {:else}
      <ScrollArea.Root class="max-h-[60vh] w-full" type="always">
        <div class="contents">
          <div>
            <Tiptap
              {...testIdProps("contentEditor")}
              controller={contentEditor}
              class="w-full min-w-0 flex-1 pl-2 pr-5 [flex-basis:max-content]"
              fuckYourPadding
            />
          </div>
        </div>
      </ScrollArea.Root>
    {/if}
  </div>
  {#if !isMobile}
    {@render belowEditors?.()}
    <div class="flex w-full flex-row items-center justify-between gap-2">
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Attach file"
          onclick={handleAttachFile}
        >
          <Paperclip class="size-4" />
        </button>
        <Popover.Root bind:open={emojiPickerOpen}>
          <Popover.Trigger>
            {#snippet child({ props })}
              <button
                type="button"
                {...props}
                class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Insert emoji"
              >
                <SmilePlus class="size-4" />
              </button>
            {/snippet}
          </Popover.Trigger>
          <Popover.Content
            class="w-fit p-0 data-[state=closed]:hidden"
            onOpenAutoFocus={(e) => {
              e.preventDefault();
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
            }}
          >
            <EmojiPicker onSelect={handleEmojiSelect} />
          </Popover.Content>
        </Popover.Root>
      </div>
      <div class="ml-auto flex items-center gap-2">
        {@render primaryButton(false)}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet teamSelector(compact: boolean)}
  <TeamSelector
    {circles}
    {selectedCircleId}
    {compact}
    bind:this={teamSelectorRef}
    onSelect={onCircleSelect}
  />
{/snippet}

{#snippet primaryButton(isMobile: boolean)}
  <Button
    class={isMobile
      ? "size-10 shrink-0 rounded-full bg-brand-600 p-0 text-white hover:bg-brand-700"
      : "bg-brand-600 text-white hover:bg-brand-700"}
    disabled={primaryDisabled || primaryPending}
    onclick={onPrimary}
    aria-label={isMobile ? primaryLabel : undefined}
  >
    {#if isMobile}
      {#if primaryPending}
        <LoaderCircle class="size-5 animate-spin" />
      {:else}
        <Send class="size-5" />
      {/if}
    {:else}
      {#if primaryPending}
        <LoaderCircle class="size-4 animate-spin" />
      {/if}
      {primaryLabel}
    {/if}
  </Button>
{/snippet}
