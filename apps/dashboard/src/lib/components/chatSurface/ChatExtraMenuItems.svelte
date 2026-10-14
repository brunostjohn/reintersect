<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import type { ChatSurface } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import AlarmClockOff from "@lucide/svelte/icons/alarm-clock-off";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import { m } from "@reintersect/copy/messages";
  import { decodeReactionKey } from "@reintersect/effect/schema";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { FOLLOW_UP_MAX_HORIZON } from "@reintersect/zero/mutations";
  import { untrack } from "svelte";
  import { useMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { followUpPresets } from "$lib/components/dms/followUps/followUps";
  import { useDmMoveFlow } from "$lib/components/dms/move/moveFlow.svelte";
  import { isCircleAgentReactionActor } from "$lib/components/reactions/reactionActors";
  import { getReactionLabel } from "$lib/components/reactions/reactionDetails";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { browserTimeZone } from "$lib/utils/browserTimeZone";
  import { useChatFollowUps } from "./chatExtras.svelte";

  interface Props {
    row: ChatMessageRow;
    surface: ChatSurface;
  }

  const { row, surface }: Props = $props();

  const chatSurface = untrack(() => surface);
  const followUps = useChatFollowUps(chatSurface);
  const move = useDmMoveFlow();
  const reactions = useMessageReactions(() => row);
  const writable = chatSurface.useWritable();
  const customEmoji = useOptionalCustomEmojiAdapter();

  const presets = followUpPresets({ now: Date.now(), timeZone: browserTimeZone() ?? null });

  const emojiName = (emoji: string) =>
    decodeReactionKey(emoji)._tag === "custom" ? getReactionLabel(emoji, customEmoji) : emoji;

  const canFollowUp = $derived(followUps?.allows(row) === true);
  const canMove = $derived(move?.enabled === true && move.isSelectable(row));
  const pending = $derived(followUps?.forMessage(row.messageId));
  const followUpLabel = $derived(
    followUps?.kindFor(row) === "noReplyBy"
      ? m.dm_extras_follow_up_no_reply()
      : m.dm_extras_follow_up_remind(),
  );
  const agentEmojis = $derived(
    reactions.removeAgent === undefined || !writable.current
      ? []
      : row.reactions
          .filter(({ actors }) => actors.some(isCircleAgentReactionActor))
          .map(({ emoji }) => emoji),
  );
</script>

{#if canFollowUp || canMove || agentEmojis.length > 0}
  <DropdownContextMenu.Separator />

  {#if canFollowUp && pending}
    <DropdownContextMenu.Item closeOnSelect onSelect={() => followUps?.cancel(pending)}>
      <AlarmClockOff class="mr-2 size-4" />
      {m.dm_extras_follow_up_cancel()}
    </DropdownContextMenu.Item>
  {:else if canFollowUp}
    <DropdownContextMenu.Sub mobileTitle={followUpLabel}>
      <DropdownContextMenu.SubTrigger>
        <AlarmClock class="mr-2 size-4" />
        {followUpLabel}
      </DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent>
        <WhenField
          max={FOLLOW_UP_MAX_HORIZON}
          label={m.dm_extras_follow_up_input_label()}
          placeholder={m.dm_extras_follow_up_input_placeholder()}
          tooFar={m.dm_extras_follow_up_too_far()}
        >
          {#snippet pick({ untilMs, content })}
            <DropdownContextMenu.Item
              closeOnSelect
              onSelect={() => followUps?.set({ message: row, dueAt: untilMs, source: "typed" })}
            >
              {@render content()}
            </DropdownContextMenu.Item>
          {/snippet}

          {#each presets as preset (preset.preset)}
            <DropdownContextMenu.Item
              closeOnSelect
              onSelect={() =>
                followUps?.set({ message: row, dueAt: preset.dueAt, source: "preset" })}
            >
              {preset.label()}
            </DropdownContextMenu.Item>
          {/each}
        </WhenField>
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>
  {/if}

  {#if canMove}
    <DropdownContextMenu.Item closeOnSelect onSelect={() => move?.start(row)}>
      <FolderInput class="mr-2 size-4" />
      {m.dm_extras_move_menu()}
    </DropdownContextMenu.Item>
  {/if}

  {#each agentEmojis as emoji (emoji)}
    <DropdownContextMenu.Item closeOnSelect onSelect={() => reactions.removeAgent?.(emoji)}>
      <CircleMinus class="mr-2 size-4" />
      {m.dm_extras_agent_reaction_remove({ emoji: emojiName(emoji) })}
    </DropdownContextMenu.Item>
  {/each}
{/if}
