<script module lang="ts">
  const CARD_CLICK_IGNORED =
    "input, button, a, [data-chips], [data-circle-name], [role=menu], [role=menuitem], [role=dialog]";
</script>

<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { CircleDraftGroup } from "./types";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox, cn } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { PRIVATE_CHANNEL_NOTE } from "$lib/components/slackImport/copy";
  import { EmojiPicker } from "$lib/components/ui";
  import ChannelChip from "./ChannelChip.svelte";
  import { CIRCLE_NAME_MAX_LENGTH, circleDisplayName } from "./circleDraftGroup";

  interface Props {
    draft: CirclesDraft;
    group: CircleDraftGroup;
  }

  const { draft, group }: Props = $props();

  const channels = $derived(draft.channelsFor(group.key));
  const memberCount = $derived(draft.memberCountFor(group.key));
  const description = $derived(draft.descriptionFor(group.key));
  const label = $derived(circleDisplayName(group));
  const hasPrivateChannel = $derived(Array.some(channels, (channel) => channel.isPrivate));

  const pickEmoji = (emoji: Emoji) =>
    Option.map(Array.head(emoji.skins), ({ native }) => draft.setEmoji(group.key, native));

  const toggleFromCard = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest(CARD_CLICK_IGNORED)) return;

    draft.toggleInclude(group.key);
  };
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<!-- biome-ignore lint/a11y/useKeyWithClickEvents: the Checkbox is the keyboard control -->
<article
  class={cn(
    "flex cursor-pointer items-start gap-3 rounded-xl border border-border/70 px-3.5 py-3 transition-colors hover:bg-muted/30 sm:px-4",
    !group.included && "bg-muted/50 hover:bg-muted/60",
  )}
  aria-label={label}
  onclick={toggleFromCard}
>
  <EmojiPicker value={group.emoji} randomDefaultEmoji={false} onEmojiClick={pickEmoji} />

  <div class={cn("flex min-w-0 flex-1 flex-col gap-1", !group.included && "opacity-60")}>
    <div class="flex min-w-0 items-center gap-3">
      <div class="flex min-w-0 flex-1">
        <label
          class="-mx-1 inline-flex h-7 min-w-0 max-w-full cursor-text items-center gap-1.5 rounded-md px-1 transition-colors hover:bg-muted/50 focus-within:bg-muted/50"
          data-circle-name
        >
          <span class="grid min-w-0 grid-cols-[minmax(0,auto)] text-sm font-medium">
            <span
              class="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre pr-px"
              aria-hidden="true"
              >{group.name || m.slack_import_circle_name_placeholder()}</span
            >
            <input
              class="col-start-1 row-start-1 w-full min-w-0 truncate bg-transparent pr-px outline-none placeholder:text-muted-foreground"
              value={group.name}
              size={1}
              maxlength={CIRCLE_NAME_MAX_LENGTH}
              placeholder={m.slack_import_circle_name_placeholder()}
              aria-label={m.slack_import_circle_name_label()}
              aria-invalid={group.included && group.name.trim().length === 0}
              oninput={(event) => draft.rename(group.key, event.currentTarget.value)}
            >
          </span>
          <Pencil class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </label>
      </div>
      <span class="shrink-0 text-[13px] text-muted-foreground tabular-nums">
        {m.slack_import_count_people({ count: memberCount })}
      </span>
    </div>

    {#if description}
      <p class="line-clamp-2 text-pretty text-[13px] leading-5 text-muted-foreground">
        {description}
      </p>
    {/if}

    <div class="mt-1 flex cursor-default flex-wrap gap-1.5" data-chips>
      {#each channels as channel (channel.id)}
        <ChannelChip {draft} {channel} />
      {/each}
    </div>

    {#if hasPrivateChannel}
      <p class="mt-1 text-pretty text-[13px] leading-5 text-muted-foreground">
        {PRIVATE_CHANNEL_NOTE}
      </p>
    {/if}

    {#if group.reason}
      <p class="mt-1 text-pretty text-[11px] leading-4 text-muted-foreground">{group.reason}</p>
    {/if}
  </div>

  <Checkbox
    class="mt-1.5 shrink-0"
    checked={group.included}
    onCheckedChange={() => draft.toggleInclude(group.key)}
    aria-label={m.slack_import_include_circle({ circle: label })}
  />
</article>
