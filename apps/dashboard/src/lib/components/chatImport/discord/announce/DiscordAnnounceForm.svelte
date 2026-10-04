<script lang="ts">
  import type { DiscordAnnounceChannelRow } from "./types";
  import Hash from "@lucide/svelte/icons/hash";
  import Megaphone from "@lucide/svelte/icons/megaphone";
  import { m } from "@reintersect/copy/messages";
  import { Label, Select, Textarea } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { channelLabel } from "$lib/components/chatImport/format";
  import { DISCORD_MESSAGE_COUNTER_FROM, DISCORD_MESSAGE_MAX_LENGTH } from "./discordAnnouncement";

  interface Props {
    channels: ReadonlyArray<DiscordAnnounceChannelRow>;
    channelId?: string;
    text: string;
    disabled: boolean;
    unavailableChannelId?: string;
    channelError?: string;
  }

  let {
    channels,
    channelId = $bindable(),
    text = $bindable(),
    disabled,
    unavailableChannelId,
    channelError,
  }: Props = $props();

  const selected = $derived(Array.findFirst(channels, (channel) => channel.id === channelId));
  const remaining = $derived(DISCORD_MESSAGE_MAX_LENGTH - text.length);
</script>

{#snippet glyph(channel: DiscordAnnounceChannelRow)}
  {#if channel.kind === "announcement"}
    <Megaphone class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  {:else}
    <Hash class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  {/if}
{/snippet}

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-1.5">
    <Label for="discord-announce-channel" class="text-[13px]">
      {m.chat_import_announce_channel_label()}
    </Label>
    <Select.Root
      type="single"
      value={channelId ?? ""}
      onValueChange={(value) => (channelId = value)}
      {disabled}
    >
      <Select.Trigger
        id="discord-announce-channel"
        class="h-9 rounded-md text-[13px] aria-[invalid=true]:border-destructive/60"
        aria-invalid={channelError ? true : undefined}
        aria-describedby={channelError ? "discord-announce-channel-error" : undefined}
      >
        {#if Option.isSome(selected)}
          <div class="flex min-w-0 items-center gap-1.5">
            {@render glyph(selected.value)}
            <span class="truncate">{selected.value.name}</span>
          </div>
        {:else}
          {m.chat_import_announce_channel_label()}
        {/if}
      </Select.Trigger>
      <Select.Content>
        {#each channels as channel (channel.id)}
          <Select.Item
            value={channel.id}
            label={channelLabel(channel.name)}
            disabled={channel.id === unavailableChannelId}
            class="text-[13px]"
          >
            {@render glyph(channel)}
            <span class="min-w-0 flex-1 truncate">{channel.name}</span>
            {#if channel.categoryName}
              <span class="max-w-[45%] shrink-0 truncate pl-2 text-xs text-muted-foreground">
                {channel.categoryName}
              </span>
            {/if}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
    {#if channelError}
      <p
        id="discord-announce-channel-error"
        class="text-pretty text-[13px] leading-5 text-destructive dark:text-red-400"
        role="alert"
      >
        {channelError}
      </p>
    {/if}
  </div>

  <div class="flex flex-col gap-1.5">
    <Label for="discord-announce-message" class="text-[13px]">
      {m.chat_import_announce_discord_message_label()}
    </Label>
    <Textarea
      id="discord-announce-message"
      bind:value={text}
      rows={4}
      maxlength={DISCORD_MESSAGE_MAX_LENGTH}
      {disabled}
      class="max-h-72 min-h-24 resize-none text-pretty leading-6 [field-sizing:content]"
    />
    {#if remaining <= DISCORD_MESSAGE_COUNTER_FROM}
      <p class="self-end text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {m.chat_import_announce_discord_characters_left({ count: remaining })}
      </p>
    {/if}
  </div>
</div>
