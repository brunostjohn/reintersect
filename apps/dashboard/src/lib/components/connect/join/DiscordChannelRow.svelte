<script lang="ts">
  import type { DiscordChannelKind, DiscordInstallChannel } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import Hash from "@lucide/svelte/icons/hash";
  import Image from "@lucide/svelte/icons/image";
  import Lock from "@lucide/svelte/icons/lock";
  import Megaphone from "@lucide/svelte/icons/megaphone";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { discordChannelHint, discordUsableTags } from "./discordChannels";

  interface Props {
    channel: DiscordInstallChannel;
    group: string;
    selected: boolean;
    tagId: string | undefined;
    disabled?: boolean;
    onselect: () => void;
    ontag: (tagId: string | undefined) => void;
  }

  const { channel, group, selected, tagId, disabled = false, onselect, ontag }: Props = $props();

  const KIND_ICONS: Record<DiscordChannelKind, typeof Hash> = {
    text: Hash,
    announcement: Megaphone,
    forum: MessagesSquare,
    media: Image,
  };

  const KIND_LABELS: Record<DiscordChannelKind, () => string> = {
    text: m.connect_discord_picker_kind_text,
    announcement: m.connect_discord_picker_kind_announcement,
    forum: m.connect_discord_picker_kind_forum,
    media: m.connect_discord_picker_kind_media,
  };

  const rowId = $props.id();

  const hint = $derived(Option.getOrUndefined(discordChannelHint(channel)));
  const tags = $derived(discordUsableTags(channel));
  const showTags = $derived(selected && hint === undefined && tags.length > 0);
  const KindIcon = $derived(KIND_ICONS[channel.kind]);
</script>

{#snippet tagChip(id: string | undefined, label: string)}
  <label
    class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border bg-background px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground has-[:checked]:border-foreground/40 has-[:checked]:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
  >
    <input
      type="radio"
      name={`${group}-tag`}
      class="sr-only"
      checked={tagId === id}
      {disabled}
      onchange={() => ontag(id)}
    >
    {#if tagId === id}
      <Check class="size-3 shrink-0" aria-hidden="true" />
    {/if}
    <span class="max-w-48 truncate">{label}</span>
  </label>
{/snippet}

<div class={[showTags && "bg-muted/60"]} data-testid="connect-discord-channel-row">
  <label
    class={[
      "flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring",
      hint ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer hover:bg-muted/40",
      selected && !showTags && "bg-muted/60",
    ]}
  >
    <input
      type="radio"
      name={group}
      value={channel.id}
      class="sr-only"
      checked={selected}
      disabled={disabled || hint !== undefined}
      aria-describedby={hint ? `${rowId}-hint` : undefined}
      onchange={onselect}
    >
    <KindIcon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="sr-only">{KIND_LABELS[channel.kind]()}</span>
    <span
      class="flex min-w-0 flex-1 flex-col gap-0.5 @md/discord-channels:flex-row @md/discord-channels:items-center @md/discord-channels:gap-3"
    >
      <span class="flex min-w-0 items-center gap-1.5">
        <span class="truncate">{channel.name}</span>
        {#if channel.private}
          <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="sr-only">{m.connect_join_picker_private_channel()}</span>
        {/if}
      </span>
      {#if hint}
        <span
          id={`${rowId}-hint`}
          class="text-pretty text-xs text-muted-foreground @md/discord-channels:ml-auto @md/discord-channels:max-w-[60%] @md/discord-channels:shrink-0 @md/discord-channels:truncate"
        >
          {hint}
        </span>
      {:else if channel.requireTag}
        <span
          class="text-[11px] font-medium text-muted-foreground @md/discord-channels:ml-auto @md/discord-channels:shrink-0"
        >
          {m.connect_discord_picker_requires_tag()}
        </span>
      {/if}
    </span>
  </label>

  {#if showTags}
    <div
      role="radiogroup"
      aria-labelledby={`${rowId}-tags`}
      aria-required={channel.requireTag}
      class="flex flex-col gap-2 pb-3 pl-10 pr-3"
    >
      <p id={`${rowId}-tags`} class="text-xs text-muted-foreground">
        {channel.requireTag
          ? m.connect_discord_picker_tag_required_label()
          : m.connect_discord_picker_tag_optional_label()}
      </p>
      <div class="flex flex-wrap gap-1.5">
        {#if !channel.requireTag}
          {@render tagChip(undefined, m.connect_discord_picker_no_tag())}
        {/if}
        {#each tags as tag (tag.id)}
          {@render tagChip(tag.id, tag.name)}
        {/each}
      </div>
    </div>
  {/if}
</div>
