<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { Tiptap } from "@reintersect/tiptap-svelte";
  import { cn, KeyboardInset, ScrollArea } from "@reintersect/ui";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import BottomAccessories from "./BottomAccessories.svelte";
  import TopAccessories from "./TopAccessories.svelte";

  interface Props {
    tiptap: TiptapController;
    typers?: string[];
    readyToSend: boolean;
    onSendMessage: () => void;
    editLastMessageHotkey?: Attachment<HTMLElement>;
  }

  const {
    tiptap,
    typers = [],
    readyToSend,
    onSendMessage,
    editLastMessageHotkey,
  }: Props = $props();

  const keyboardInset = new KeyboardInset();
</script>

<div
  class="relative z-10 -mt-6 w-full shrink-0 px-1.5 pb-[var(--dm-bottom-gap)] sm:px-4"
  style:--dm-bottom-gap={keyboardInset.scrollPadding > 0
    ? "0.5rem"
    : "calc(0.75rem + env(safe-area-inset-bottom, 0px))"}
  {@attach editLastMessageHotkey}
>
  <TypersWrapper
    {typers}
    containerClass="mx-6 rounded-t-2xl border border-b-0 border-muted-foreground/10 bg-muted/30 p-2"
  />
  <fieldset
    aria-label={m.common_a11y_message_composer()}
    class={cn(
      "min-w-0 w-full rounded-3xl border border-muted-foreground/15 bg-[color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--background)))] p-1 transition-colors",
      { "sm:border-muted-foreground/30": tiptap.isFocused },
    )}
  >
    <div class="mx-2 border-b border-border/70">
      <TopAccessories {tiptap} />
    </div>
    <ScrollArea.Root
      type="auto"
      class="max-h-32 sm:max-h-[min(40dvh,20rem)] [&_[data-scroll-area-viewport]]:overscroll-contain"
    >
      <Tiptap controller={tiptap} fuckYourPadding />
    </ScrollArea.Root>
    <BottomAccessories {tiptap} {readyToSend} {onSendMessage} />
  </fieldset>
</div>
