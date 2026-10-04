<script lang="ts">
  import type { SlackInstallation, SlackInstallChannel } from "./types";
  import Hash from "@lucide/svelte/icons/hash";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import Search from "@lucide/svelte/icons/search";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Skeleton } from "@reintersect/ui";
  import { pickerChannels } from "./channels";

  interface Props {
    installation: SlackInstallation | undefined;
    channels: ReadonlyArray<SlackInstallChannel> | undefined;
    context?: string | undefined;
    loadError?: string | undefined;
    choosing?: boolean;
    chooseError?: string | undefined;
    onretry: () => void;
    onchoose: (channelId: string) => void;
  }

  const {
    installation,
    channels,
    context,
    loadError,
    choosing = false,
    chooseError,
    onretry,
    onchoose,
  }: Props = $props();

  const listId = $props.id();

  let query = $state("");
  let selectedId = $state<string | undefined>(undefined);

  const visible = $derived(pickerChannels(channels ?? [], query));
</script>

{#snippet rowSkeleton()}
  <div class="flex h-11 items-center gap-3 px-3">
    <Skeleton class="size-4 rounded-sm" />
    <Skeleton class="h-3.5 w-40 max-w-[50%]" />
    <Skeleton class="ml-auto h-3 w-16" />
  </div>
{/snippet}

<section class="flex flex-col gap-6" data-testid="connect-channel-picker">
  <div class="flex flex-col gap-2">
    {#if context}
      <p class="text-[13px] text-muted-foreground">{context}</p>
    {/if}
    <h1 class="text-xl font-semibold tracking-tight sm:text-2xl">
      {m.connect_join_picker_title()}
    </h1>
    <p class="text-sm text-muted-foreground">{m.connect_join_picker_subtitle()}</p>
  </div>

  {#if loadError}
    <div class="flex flex-col items-start gap-3" role="alert">
      <p class="text-sm">{loadError}</p>
      <Button variant="outline" onclick={onretry}>{m.common_actions_try_again()}</Button>
    </div>
  {:else if !channels}
    <div
      class="flex flex-col gap-3"
      role="status"
      aria-busy="true"
      aria-label={m.connect_join_picker_loading()}
    >
      <div class="flex items-center gap-2">
        <Skeleton class="size-6 rounded-[22%]" />
        <Skeleton class="h-3.5 w-32" />
      </div>
      <Skeleton class="h-10 w-full rounded-md" />
      <div class="divide-y rounded-xl border">
        {@render rowSkeleton()}
        {@render rowSkeleton()}
        {@render rowSkeleton()}
        {@render rowSkeleton()}
      </div>
    </div>
  {:else}
    <form
      class="flex flex-col gap-3"
      onsubmit={(event) => {
        event.preventDefault();
        if (selectedId) onchoose(selectedId);
      }}
    >
      {#if installation}
        <div class="flex items-center gap-2 text-[13px] text-muted-foreground">
          <ConnectPeerLogo
            id={installation.slackTeamName}
            name={installation.slackTeamName}
            avatarUrl={installation.slackTeamIconUrl}
            class="size-6 rounded-[22%]"
            fallbackClass="text-[10px] [&_span]:rounded-none"
          />
          <span class="truncate">{installation.slackTeamName}</span>
        </div>
      {/if}

      {#if channels.length === 0}
        <div class="flex flex-col items-start gap-3 rounded-xl border px-4 py-5">
          <p class="text-[13px] text-muted-foreground">{m.connect_join_picker_empty()}</p>
          <Button variant="outline" size="sm" onclick={onretry}>
            {m.connect_join_picker_refresh()}
          </Button>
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
          class="max-h-[min(24rem,50dvh)] divide-y overflow-y-auto overscroll-contain rounded-xl border"
          aria-label={m.connect_join_picker_title()}
        >
          {#each visible as channel (channel.id)}
            <label
              class="flex h-11 cursor-pointer items-center gap-3 px-3 text-sm transition-colors hover:bg-muted/40 has-[:checked]:bg-muted/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name="channel"
                value={channel.id}
                class="sr-only"
                bind:group={selectedId}
                disabled={choosing}
              >
              {#if channel.isPrivate}
                <Lock class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="sr-only">{m.connect_join_picker_private_channel()}</span>
              {:else}
                <Hash class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {/if}
              <span class="min-w-0 flex-1 truncate">{channel.name}</span>
              {#if channel.memberCount !== undefined}
                <span class="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
                  {m.connect_join_picker_members({ count: channel.memberCount })}
                </span>
              {/if}
            </label>
          {:else}
            <p class="px-3 py-4 text-[13px] text-muted-foreground">
              {m.connect_join_picker_no_match({ query: query.trim() })}
            </p>
          {/each}
        </fieldset>
      {/if}

      <p class="text-xs text-muted-foreground">{m.connect_join_picker_private_note()}</p>

      {#if chooseError}
        <p role="alert" class="text-[13px] text-destructive">{chooseError}</p>
      {/if}

      <Button
        type="submit"
        class="self-start bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 max-sm:w-full"
        disabled={!selectedId || choosing}
        data-testid="connect-channel-picker-confirm"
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
