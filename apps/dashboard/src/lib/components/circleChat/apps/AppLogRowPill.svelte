<script module lang="ts">
  const TOOLTIP_DELAY_MS = 800;

  const ACTION_CLASS =
    "size-7 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground";
</script>

<script lang="ts">
  import type { Component } from "svelte";
  import type { AppLogEvent } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import LinkIcon from "@lucide/svelte/icons/link";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useAppLog } from "./appLogState.svelte";

  interface ActionOptions {
    readonly icon: Component<{ class?: string }>;
    readonly label: string;
    readonly hint?: string;
    readonly props: Record<string, unknown>;
  }

  interface Props {
    event: AppLogEvent;
    pickerOpen?: boolean;
    onReact: (emoji: string) => void;
    class?: string;
  }

  let { event, pickerOpen = $bindable(false), onReact, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const writable = interaction.surface.useWritable();
  const { actions } = useAppLog();

  const thread = $derived(event.thread);
</script>

{#snippet action({ icon: Icon, label, hint, props }: ActionOptions)}
  <Tooltip.Root delayDuration={TOOLTIP_DELAY_MS}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <Button
          {...mergeProps(tooltipProps, props)}
          variant="ghost"
          size="icon"
          class={ACTION_CLASS}
          aria-label={label}
        >
          <Icon class="!size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="max-w-60">
      <span class="block">{label}</span>
      {#if hint}
        <span class="block text-xs text-white/70">{hint}</span>
      {/if}
    </Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div
  class={cn(
    "flex items-center gap-0.5 rounded-full border bg-background p-0.5 shadow-sm",
    className,
  )}
  data-app-log-pill=""
>
  {#if writable.current}
    <ReactionPicker
      bind:open={pickerOpen}
      teamId={interaction.surface.reactionTeamId}
      onReactionSelect={onReact}
    >
      <Popover.Trigger>
        {#snippet child({ props })}
          {@render action({ icon: SmilePlus, label: m.common_actions_add_reaction(), props })}
        {/snippet}
      </Popover.Trigger>
    </ReactionPicker>
  {/if}

  {#if thread.moved}
    {@render action({
      icon: PanelRightOpen,
      label: m.circle_chat_stream_action_open_conversation(),
      props: { onclick: () => actions.open(thread.id) },
    })}

    {#if thread.anchorEntryId !== null}
      {@const anchorEntryId = thread.anchorEntryId}

      {@render action({
        icon: MessageSquareText,
        label: m.circle_chat_stream_action_show_in_chat(),
        props: { onclick: () => void goto(actions.chatHref(anchorEntryId)) },
      })}
    {/if}

    {@render action({
      icon: LinkIcon,
      label: m.common_actions_copy_link(),
      props: { onclick: () => actions.copyLink(thread.id) },
    })}
  {:else}
    {@render action({
      icon: ArrowRight,
      label: m.circles_apps_log_move(),
      hint: m.circles_apps_log_move_hint(),
      props: { onclick: () => actions.move(thread.id) },
    })}
  {/if}
</div>
