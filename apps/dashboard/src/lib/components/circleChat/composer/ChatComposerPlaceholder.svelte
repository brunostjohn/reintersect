<script module lang="ts">
  import type { Component } from "svelte";
  import Paperclip from "@lucide/svelte/icons/paperclip";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Gif } from "$lib/components/icons";

  const SEND_BUTTON_CLASS =
    "ml-auto h-8 w-8 rounded-full bg-brand-500/70 text-white transition-all hover:bg-brand-500";

  interface PlaceholderAction {
    readonly Icon: Component<{ class?: string }>;
    readonly label: () => string;
  }

  const ACTIONS: ReadonlyArray<PlaceholderAction> = [
    { Icon: Paperclip, label: m.circle_chat_composer_attach },
    { Icon: SmilePlus, label: m.common_actions_insert_emoji },
    { Icon: Gif, label: m.circle_chat_composer_gif },
  ];
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import { TiptapPlaceholder } from "@reintersect/tiptap-svelte";
  import { Button, cn } from "@reintersect/ui";
  import {
    COMPOSER_ACTION_CLASS,
    COMPOSER_ACTIONS_GROUP_CLASS,
    COMPOSER_ACTIONS_ROW_CLASS,
    COMPOSER_EDITOR_CLASS,
    COMPOSER_FOCUSED_CLASS,
    COMPOSER_FOOTER_CLASS,
    COMPOSER_HINT_CLASS,
    COMPOSER_SCROLL_CLASS,
    COMPOSER_SECTION_CLASS,
    COMPOSER_SHELL_CLASS,
    COMPOSER_SURFACE_CLASS,
  } from "./composerSurface";

  interface Props {
    placeholder: string;
    focused?: boolean;
    intent?: Attachment<HTMLElement>;
  }

  const { placeholder, focused = false, intent }: Props = $props();
</script>

<section
  aria-label={m.common_a11y_message_composer()}
  class={COMPOSER_SECTION_CLASS}
  data-chat-composer=""
  data-composer-placeholder=""
  {@attach intent}
>
  <div class="relative h-0"></div>
  <div class={cn(COMPOSER_SHELL_CLASS, COMPOSER_SURFACE_CLASS, focused && COMPOSER_FOCUSED_CLASS)}>
    <div class={cn("relative overflow-hidden", COMPOSER_SCROLL_CLASS)}>
      <TiptapPlaceholder
        type="messages"
        {placeholder}
        editorClass={COMPOSER_EDITOR_CLASS}
        fuckYourPadding
        data-composer-placeholder-editor=""
      />
    </div>

    <div class={COMPOSER_ACTIONS_ROW_CLASS}>
      <div class={COMPOSER_ACTIONS_GROUP_CLASS}>
        {#each ACTIONS as { Icon, label } (label)}
          <button type="button" tabindex={-1} class={COMPOSER_ACTION_CLASS} aria-label={label()}>
            <Icon class="size-4" />
          </button>
        {/each}
      </div>

      <p class={COMPOSER_HINT_CLASS}></p>

      <Button class={SEND_BUTTON_CLASS} disabled tabindex={-1}>
        <ArrowUp />
      </Button>
    </div>
  </div>
  <div class={COMPOSER_FOOTER_CLASS}></div>
</section>
