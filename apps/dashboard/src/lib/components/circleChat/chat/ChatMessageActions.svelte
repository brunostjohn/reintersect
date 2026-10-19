<script module lang="ts">
  import { buttonVariants, cn } from "@reintersect/ui";
  import { createAttachmentKey } from "svelte/attachments";

  const OPEN_CONVERSATION_INTENT_KEY = createAttachmentKey();

  const ACTION_BUTTON_CLASS =
    "size-7 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground";

  const STAND_IN_CLASS = cn(
    buttonVariants({ variant: "ghost", size: "icon" }),
    ACTION_BUTTON_CLASS,
  );

  const MORE_TEST_ID = "chatMessageMoreOptions";
</script>

<script lang="ts">
  import type { Component } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ChatPrimaryAction } from "$lib/components/circleChat/types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LinkIcon from "@lucide/svelte/icons/link";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    DropdownContextMenu,
    mergeProps,
    Popover,
    Tooltip,
    useActionFeedback,
  } from "@reintersect/ui";
  import CopyFeedbackIcon from "$lib/components/copyFeedback/CopyFeedbackIcon.svelte";
  import { copyFeedbackOptions } from "$lib/components/copyFeedback/copyFeedbackOptions";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { testIdProps } from "$lib/utils";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface ActionOptions {
    readonly icon: Component<{ class?: string }>;
    readonly label: string;
    readonly props: Record<string, unknown>;
  }

  interface Props {
    open: boolean;
    pinned?: boolean;
    inset?: number;
    top?: number;
    emojiPickerOpen?: boolean;
    onReact: (emoji: string) => void;
    primaryAction?: ChatPrimaryAction;
    onCopyLink: () => Promise<void> | void;
    onOpenConversation?: () => void;
    openConversationIntent?: Attachment<HTMLElement>;
    onShowInChat?: () => void;
    onMore?: () => void;
  }

  let {
    open,
    pinned = false,
    inset = 12,
    top = -16,
    emojiPickerOpen = $bindable(false),
    onReact,
    primaryAction,
    onCopyLink,
    onOpenConversation,
    openConversationIntent,
    onShowInChat,
    onMore,
  }: Props = $props();

  const { surface } = useChatInteraction();
  const writable = surface.useWritable();

  const copyFeedback = useActionFeedback(() =>
    copyFeedbackOptions({ label: m.common_actions_copy_link() }),
  );
  const copyLink = () => void copyFeedback.run(onCopyLink).catch(() => undefined);

  let toolbar = $state<HTMLElement | null>(null);
  let armed = $state(false);
  const opened = { once: false };
  const focusHandoff = { index: -1, click: false };

  const interactive = $derived.by(() => {
    opened.once ||= open;

    return opened.once || armed || emojiPickerOpen;
  });

  const keepComposerFocus = {
    onpointerdown: (event: PointerEvent) => event.preventDefault(),
    onmousedown: (event: MouseEvent) => event.preventDefault(),
  };

  const messageAction = $derived.by(() => {
    if (primaryAction === undefined) return undefined;

    const editing = primaryAction.kind === "edit";

    return {
      icon: editing ? Pencil : ReplyIcon,
      label: editing ? m.common_actions_edit() : m.common_actions_reply(),
      props: {
        ...(editing ? {} : keepComposerFocus),
        onclick: primaryAction.onSelect,
      },
    };
  });

  const buttonsOf = (element: HTMLElement) => [...element.querySelectorAll("button")];

  const handOff = (target: EventTarget | null, click: boolean) => {
    if (toolbar === null || !(target instanceof HTMLButtonElement)) return;

    focusHandoff.index = buttonsOf(toolbar).indexOf(target);
    focusHandoff.click = click;
    armed = true;
  };

  const armOnFocus = (event: FocusEvent) => {
    if (interactive) return;

    handOff(event.target, false);
  };

  const openMoreFromStandIn = (event: MouseEvent) => {
    handOff(event.currentTarget, true);
  };

  $effect(() => {
    if (!interactive || toolbar === null || focusHandoff.index < 0) return;

    const target = buttonsOf(toolbar)[focusHandoff.index];
    const { click } = focusHandoff;
    focusHandoff.index = -1;
    focusHandoff.click = false;
    target?.focus();
    if (click) target?.click();
  });
</script>

{#snippet action({ icon: Icon, label, props }: ActionOptions)}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <Button
          {...mergeProps(tooltipProps, props)}
          variant="ghost"
          size="icon"
          class={ACTION_BUTTON_CLASS}
          aria-label={label}
        >
          <Icon class="!size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div
  bind:this={toolbar}
  class={cn(
    "absolute z-10 flex items-center gap-0.5 rounded-full border bg-background p-0.5 shadow-sm",
    !pinned && "max-lg:hidden",
    !open && copyFeedback.status === "idle" && "pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100",
  )}
  style:top="{top}px"
  style:right="{inset}px"
  role="toolbar"
  aria-label={m.circle_chat_stream_actions_label()}
  data-chat-actions=""
  onfocusin={armOnFocus}
>
  {#if interactive}
    {#if writable.current}
      <ReactionPicker
        bind:open={emojiPickerOpen}
        teamId={surface.reactionTeamId}
        onReactionSelect={onReact}
      >
        <Popover.Trigger>
          {#snippet child({ props: popoverProps })}
            {@render action({
              icon: SmilePlus,
              label: m.common_actions_add_reaction(),
              props: popoverProps,
            })}
          {/snippet}
        </Popover.Trigger>
      </ReactionPicker>

      {#if messageAction}
        {@render action(messageAction)}
      {/if}
    {/if}

    {#if onShowInChat}
      {@render action({
        icon: MessageSquareText,
        label: m.circle_chat_stream_action_show_in_chat(),
        props: { onclick: onShowInChat },
      })}
    {/if}

    {#if onOpenConversation}
      {@render action({
        icon: PanelRightOpen,
        label: m.circle_chat_stream_action_open_conversation(),
        props: {
          onclick: onOpenConversation,
          [OPEN_CONVERSATION_INTENT_KEY]: openConversationIntent,
        },
      })}
    {/if}

    <Tooltip.Root delayDuration={800}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class={ACTION_BUTTON_CLASS}
            aria-label={m.common_actions_copy_link()}
            aria-busy={copyFeedback.running || undefined}
            onclick={copyLink}
          >
            {#if copyFeedback.status === "idle"}
              <LinkIcon class="!size-4" />
            {:else}
              <CopyFeedbackIcon status={copyFeedback.status} />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{copyFeedback.tooltip}</Tooltip.Content>
    </Tooltip.Root>

    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        {@render action({
          icon: Ellipsis,
          label: m.common_a11y_more_options(),
          props: mergeProps(
            testIdProps(MORE_TEST_ID),
            onMore === undefined ? {} : { ...keepComposerFocus, onclick: onMore },
            dropdownProps,
          ),
        })}
      {/snippet}
    </DropdownContextMenu.Button>
  {:else}
    {#if writable.current}
      <button
        type="button"
        class={STAND_IN_CLASS}
        aria-label={m.common_actions_add_reaction()}
        onclick={() => (emojiPickerOpen = true)}
      ></button>

      {#if messageAction}
        <button
          type="button"
          class={STAND_IN_CLASS}
          aria-label={messageAction.label}
          {...messageAction.props}
        ></button>
      {/if}
    {/if}

    {#if onShowInChat}
      <button
        type="button"
        class={STAND_IN_CLASS}
        aria-label={m.circle_chat_stream_action_show_in_chat()}
        onclick={onShowInChat}
      ></button>
    {/if}

    {#if onOpenConversation}
      <button
        type="button"
        class={STAND_IN_CLASS}
        aria-label={m.circle_chat_stream_action_open_conversation()}
        onclick={onOpenConversation}
        {@attach openConversationIntent}
      ></button>
    {/if}

    <button
      type="button"
      class={STAND_IN_CLASS}
      aria-label={m.common_actions_copy_link()}
      onclick={() => {
        armed = true;
        copyLink();
      }}
    ></button>

    <button
      type="button"
      class={STAND_IN_CLASS}
      aria-label={m.common_a11y_more_options()}
      {...testIdProps(MORE_TEST_ID)}
      onpointerdown={onMore === undefined ? undefined : keepComposerFocus.onpointerdown}
      onmousedown={onMore === undefined ? undefined : keepComposerFocus.onmousedown}
      onclick={openMoreFromStandIn}
    ></button>
  {/if}
</div>
