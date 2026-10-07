<script lang="ts">
  import type { DiscordChannelChoice, DiscordInstallation, DiscordInstallCategory } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Search from "@lucide/svelte/icons/search";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Skeleton } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import DiscordChannelRow from "./DiscordChannelRow.svelte";
  import { discordChoice, discordPickerCategories } from "./discordChannels";

  interface Props {
    installation: DiscordInstallation | undefined;
    categories: ReadonlyArray<DiscordInstallCategory> | undefined;
    context?: string | undefined;
    loadError?: string | undefined;
    refreshing?: boolean;
    refreshError?: string | undefined;
    choosing?: boolean;
    chooseError?: string | undefined;
    onretry: () => void;
    onchoose: (choice: DiscordChannelChoice) => void;
  }

  const {
    installation,
    categories,
    context,
    loadError,
    refreshing = false,
    refreshError,
    choosing = false,
    chooseError,
    onretry,
    onchoose,
  }: Props = $props();

  const listId = $props.id();

  let query = $state("");
  let selectedId = $state<string | undefined>(undefined);
  let tagId = $state<string | undefined>(undefined);

  const channels = $derived(Array.flatMap(categories ?? [], (category) => category.channels));
  const visible = $derived(discordPickerCategories(categories ?? [], query));
  const choice = $derived(
    Option.flatMap(
      Array.findFirst(channels, (channel) => channel.id === selectedId),
      (channel) => discordChoice({ channel, tagId }),
    ),
  );
</script>

{#snippet rowSkeleton()}
  <div class="flex h-11 items-center gap-3 px-3">
    <Skeleton class="size-4 rounded-sm" />
    <Skeleton class="h-3.5 w-40 max-w-[50%]" />
    <Skeleton class="ml-auto h-3 w-24 max-w-[25%]" />
  </div>
{/snippet}

{#snippet refreshButton()}
  <Button variant="outline" size="sm" class="shrink-0" disabled={refreshing} onclick={onretry}>
    <RefreshCw class={[refreshing && "motion-safe:animate-spin"]} aria-hidden="true" />
    {m.connect_join_picker_refresh()}
  </Button>
{/snippet}

<section class="flex flex-col gap-6" data-testid="connect-discord-channel-picker">
  <div class="flex flex-col gap-2">
    {#if context}
      <p class="text-[13px] text-muted-foreground">{context}</p>
    {/if}
    <h1 class="text-xl font-semibold tracking-tight sm:text-2xl">
      {m.connect_join_picker_title()}
    </h1>
    <p class="text-sm text-muted-foreground">{m.connect_discord_picker_subtitle()}</p>
  </div>

  {#if loadError}
    <div class="flex flex-col items-start gap-3" role="alert">
      <p class="text-sm">{loadError}</p>
      <Button variant="outline" onclick={onretry}>{m.common_actions_try_again()}</Button>
    </div>
  {:else if !categories}
    <div
      class="flex flex-col gap-3"
      role="status"
      aria-busy="true"
      aria-label={m.connect_join_picker_loading()}
    >
      <div class="flex items-center gap-2">
        <Skeleton class="size-6 rounded-[20%]" />
        <Skeleton class="h-3.5 w-32" />
      </div>
      <Skeleton class="h-10 w-full rounded-md" />
      <div class="rounded-xl border">
        <div class="px-3 pb-1.5 pt-3"><Skeleton class="h-2.5 w-20" /></div>
        <div class="divide-y">
          {@render rowSkeleton()}
          {@render rowSkeleton()}
        </div>
        <div class="border-t px-3 pb-1.5 pt-3"><Skeleton class="h-2.5 w-16" /></div>
        <div class="divide-y">
          {@render rowSkeleton()}
          {@render rowSkeleton()}
        </div>
      </div>
    </div>
  {:else}
    <form
      class="flex flex-col gap-3"
      onsubmit={(event) => {
        event.preventDefault();
        if (Option.isSome(choice)) onchoose(choice.value);
      }}
    >
      {#if installation}
        <div class="flex items-center gap-2 text-[13px] text-muted-foreground">
          <ConnectPeerLogo
            id={installation.guildName}
            name={installation.guildName}
            avatarUrl={installation.guildIconUrl}
            class="size-6"
            fallbackClass="text-[10px] [&_span]:rounded-none"
          />
          <span class="truncate">{installation.guildName}</span>
        </div>
      {/if}

      {#if channels.length === 0}
        <div class="flex flex-col items-start gap-3 rounded-xl border px-4 py-5">
          <p class="text-pretty text-[13px] text-muted-foreground">
            {m.connect_discord_picker_empty()}
          </p>
          {@render refreshButton()}
        </div>
      {:else}
        <div class="relative">
          <Search
            class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            class="pl-9"
            placeholder={m.connect_join_picker_search_placeholder()}
            aria-label={m.connect_join_picker_search_placeholder()}
            aria-controls={listId}
            bind:value={query}
          />
        </div>

        <fieldset
          id={listId}
          class="@container/discord-channels max-h-[min(28rem,55dvh)] min-w-0 overflow-y-auto overscroll-contain rounded-xl border"
          aria-label={m.connect_join_picker_title()}
        >
          {#each visible as category (category.id ?? listId)}
            {@const labelId = `${listId}-${category.id}`}
            <fieldset
              aria-labelledby={category.name ? labelId : undefined}
              class="min-w-0 border-t first:border-t-0"
            >
              {#if category.name}
                <p
                  id={labelId}
                  class="sticky top-0 z-10 truncate bg-background px-3 pb-1.5 pt-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {category.name}
                </p>
              {/if}
              <div class="divide-y">
                {#each category.channels as channel (channel.id)}
                  <DiscordChannelRow
                    {channel}
                    group={listId}
                    selected={channel.id === selectedId}
                    {tagId}
                    disabled={choosing}
                    onselect={() => {
                      selectedId = channel.id;
                      tagId = undefined;
                    }}
                    ontag={(id) => (tagId = id)}
                  />
                {/each}
              </div>
            </fieldset>
          {:else}
            <p class="px-3 py-4 text-[13px] text-muted-foreground">
              {m.connect_join_picker_no_match({ query: query.trim() })}
            </p>
          {/each}
        </fieldset>

        <div class="flex items-start justify-between gap-3">
          <p class="pt-1.5 text-xs text-muted-foreground">
            {m.connect_discord_picker_private_note()}
          </p>
          {@render refreshButton()}
        </div>
      {/if}

      {#if refreshError}
        <p role="alert" class="text-[13px] text-destructive">{refreshError}</p>
      {/if}

      {#if chooseError}
        <p role="alert" class="text-[13px] text-destructive">{chooseError}</p>
      {/if}

      <Button
        type="submit"
        class="self-start bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 max-sm:w-full"
        disabled={Option.isNone(choice) || choosing}
        data-testid="connect-discord-channel-picker-confirm"
      >
        {#if choosing}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {m.connect_join_picker_connecting()}
        {:else}
          {m.connect_join_picker_confirm()}
        {/if}
      </Button>
    </form>
  {/if}
</section>
