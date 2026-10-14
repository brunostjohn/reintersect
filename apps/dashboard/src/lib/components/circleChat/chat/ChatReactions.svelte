<script module lang="ts">
  import { buttonVariants, cn } from "@reintersect/ui";

  const PICKER_BUTTON_CLASS =
    "ml-1 size-6 rounded-full p-0.5 text-muted-foreground hover:text-foreground";

  const STAND_IN_CLASS = cn(buttonVariants({ variant: "ghost", size: "sm" }), PICKER_BUTTON_CLASS);
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { MessageReactionSource } from "$lib/components/chatSurface/types";
  import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, Popover, Tooltip } from "@reintersect/ui";
  import { mergeProps } from "@reintersect/ui/utils";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    groups: ReadonlyArray<ReactionGroup>;
    onReact: (emoji: string, source: MessageReactionSource) => void;
    onUnreact: (emoji: string) => void;
    live?: boolean;
    class?: string;
  }

  const { groups, onReact, onUnreact, live = true, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const writable = interaction.surface.useWritable();

  let armed = $state(false);
  let pickerOpen = $state(false);
  const press = { active: false };
  const focusHandoff = { pending: false };

  const armOnHover = (event: PointerEvent) => {
    if (event.pointerType === "mouse") armed = true;
  };

  const armOnKeyboardFocus = () => {
    if (press.active) return;

    focusHandoff.pending = true;
    armed = true;
  };

  const armAndOpen = () => {
    press.active = false;
    armed = true;
    pickerOpen = true;
  };

  const takeFocus: Attachment<HTMLElement> = (node) => {
    if (!focusHandoff.pending) return;

    focusHandoff.pending = false;
    node.focus();
  };
</script>

{#snippet pickerButton(buttonProps: Record<string, unknown>)}
  <Button
    {...buttonProps}
    variant="ghost"
    size="sm"
    class={PICKER_BUTTON_CLASS}
    aria-label={m.common_actions_add_a_reaction()}
    data-reaction-add="interactive"
    {@attach takeFocus}
  >
    <SmilePlus class="!size-[18px]" />
  </Button>
{/snippet}

{#if groups.length > 0}
  <div class={cn("flex min-h-7 flex-wrap items-center gap-x-0 gap-y-1", className)}>
    <ReactionGroupScope {groups}>
      {#each groups as { emoji, actors } (emoji)}
        <ReactionChip
          {emoji}
          {actors}
          {live}
          compact
          tooltipTestId="reactionTooltip"
          onReact={writable.current ? (picked) => onReact(picked, "reaction_chip") : undefined}
          onUnreact={writable.current ? onUnreact : undefined}
        />
      {/each}
    </ReactionGroupScope>

    {#if writable.current && armed}
      <Tooltip.Root delayDuration={700}>
        <ReactionPicker
          bind:open={pickerOpen}
          teamId={interaction.surface.reactionTeamId}
          onReactionSelect={(picked) => onReact(picked, "reaction_picker")}
        >
          <Popover.Trigger>
            {#snippet child({ props: popoverProps })}
              <Tooltip.Trigger>
                {#snippet child({ props: tooltipProps })}
                  {@render pickerButton(mergeProps(tooltipProps, popoverProps))}
                {/snippet}
              </Tooltip.Trigger>
              <Tooltip.Content>{m.common_actions_add_a_reaction()}</Tooltip.Content>
            {/snippet}
          </Popover.Trigger>
        </ReactionPicker>
      </Tooltip.Root>
    {:else if writable.current}
      <button
        type="button"
        class={STAND_IN_CLASS}
        aria-label={m.common_actions_add_a_reaction()}
        data-reaction-add="static"
        onpointerenter={armOnHover}
        onpointerdown={() => (press.active = true)}
        onfocus={armOnKeyboardFocus}
        onclick={armAndOpen}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="lucide-icon lucide lucide-smile-plus !size-[18px]"
          aria-hidden="true"
        >
          <path d="M22 11v1a10 10 0 1 1-9-10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <line x1="9" x2="9.01" y1="9" y2="9" />
          <line x1="15" x2="15.01" y1="9" y2="9" />
          <path d="M16 5h6" />
          <path d="M19 2v6" />
        </svg>
      </button>
    {/if}
  </div>
{/if}
