<script lang="ts">
  import type { AppGithubRepositories, AppGithubRepositoryOption } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import PenLine from "@lucide/svelte/icons/pen-line";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Avatar, Button, Command, cn, Input } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Array, Effect } from "effect";
  import { page } from "$app/state";
  import { integrationCompletePath } from "$lib/components/onboarding/integrations/useIntegrationConnect.svelte";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { AppsRPCClient, eq, IntegrationsRPCClient } from "$lib/effect";
  import AppGithubTrustDialogCombobox, {
    COMBOBOX_ITEM_CLASS,
    COMBOBOX_STATUS_CLASS,
  } from "./AppGithubTrustDialogCombobox.svelte";
  import {
    appGithubRepositoriesQueryKey,
    appGithubRepositoriesQueryOptions,
  } from "./appGithubTrustDialogQueries";
  import { isValidGithubRepository } from "./appInputs";

  interface Props {
    id: string;
    labelId: string;
    appId: string;
    picked: AppGithubRepositoryOption | null;
    manual: boolean;
    typed: string;
    disabled: boolean;
    onPick: (repository: AppGithubRepositoryOption) => void;
    onManual: (prefill: string) => void;
    onChooseFromGithub: () => void;
  }

  let {
    id,
    labelId,
    appId,
    picked,
    manual,
    typed = $bindable(""),
    disabled,
    onPick,
    onManual,
    onChooseFromGithub,
  }: Props = $props();

  let open = $state(false);
  let query = $state("");
  let connectTab = $state.raw<Window | null>(null);
  let connectWaiting = $state(false);

  const queryClient = useQueryClient();
  const listing = createQuery(() => ({
    ...appGithubRepositoriesQueryOptions(appId),
    refetchOnWindowFocus: connectWaiting ? ("always" as const) : false,
  }));

  const refresh = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.ListAppGithubRepositories({ appId, refresh: true });
      }),
      onSuccess: (data: AppGithubRepositories) =>
        queryClient.setQueryData(appGithubRepositoriesQueryKey(appId), data),
    }),
  );

  const connect = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (returnTo: string) {
        const client = yield* IntegrationsRPCClient;

        return yield* client.BeginWorkspaceIntegration({ provider: "Github", returnTo });
      }),
      onSuccess: ({ authorizeUrl }: { readonly authorizeUrl: string }) => {
        if (connectTab === null) {
          window.location.assign(authorizeUrl);
          return;
        }

        connectTab.location.href = authorizeUrl;
        connectWaiting = true;
      },
      onError: () => connectTab?.close(),
    }),
  );

  const typedQuery = $derived(query.trim());
  const repositories = $derived(
    listing.data?._tag === "Connected" ? listing.data.repositories : [],
  );
  const accessUrl = $derived(listing.data?._tag === "Connected" ? listing.data.accessUrl : null);
  const matches = $derived(
    Array.filter(repositories, ({ fullName }) =>
      fullName.toLowerCase().includes(typedQuery.toLowerCase()),
    ),
  );
  const custom = $derived(
    isValidGithubRepository(typedQuery) &&
      !Array.some(
        repositories,
        ({ fullName }) => fullName.toLowerCase() === typedQuery.toLowerCase(),
      )
      ? typedQuery
      : null,
  );

  const connectDescription = $derived.by(() => {
    if (listing.data?._tag !== "NotConnected") return "";
    if (!listing.data.canConnect) return m.apps_github_connect_ask_admin();

    return connectWaiting ? m.apps_github_connect_waiting() : m.apps_github_connect_description();
  });

  const choose = (repository: AppGithubRepositoryOption) => {
    onPick(repository);
    open = false;
  };

  const enterManually = () => {
    onManual(isValidGithubRepository(typedQuery) ? typedQuery : "");
    open = false;
  };

  const startConnect = () => {
    const tab = window.open("", "_blank");

    if (tab !== null) tab.opener = null;

    connectTab = tab;
    connect.mutate(
      tab === null ? `${page.url.pathname}${page.url.search}` : integrationCompletePath("Github"),
    );
  };
</script>

{#snippet repositoryName(repository: AppGithubRepositoryOption)}
  <Avatar.Root class="size-5 rounded-md" aria-hidden="true">
    <Avatar.Image src={repository.ownerAvatarUrl} alt="" />
    <Avatar.Fallback class="text-[10px] font-medium uppercase">
      {repository.owner.slice(0, 1)}
    </Avatar.Fallback>
  </Avatar.Root>
  <span class="min-w-0 flex-1 truncate">
    <span class="text-muted-foreground">{repository.owner}/</span>{repository.name}
  </span>
  <span class="shrink-0 text-xs text-muted-foreground">
    {repository.private
      ? m.apps_github_repository_private()
      : m.apps_github_repository_public()}
  </span>
{/snippet}

{#snippet enterByHand()}
  <Button type="button" variant="ghost" size="sm" {disabled} onclick={() => onManual("")}>
    <PenLine aria-hidden="true" />
    {m.apps_github_repository_enter_manually()}
  </Button>
{/snippet}

{#snippet notice(title: string | null, description: string)}
  <div class="rounded-lg border border-border/70 bg-muted/30 p-4">
    {#if title !== null}
      <p class="flex items-center gap-2 text-sm font-medium">
        <GithubIcon class="size-4 shrink-0" />
        {title}
      </p>
    {/if}
    <p class="text-pretty text-[13px] text-muted-foreground" class:mt-1={title !== null}>
      {description}
    </p>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      {@render noticeActions()}
    </div>
    {#if refresh.isError}
      <p class="mt-2 text-[13px] text-destructive" role="alert">
        {m.apps_github_repositories_failed()}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet noticeActions()}
  {#if listing.isError}
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || listing.isFetching}
      onclick={() => void listing.refetch()}
    >
      <RefreshCw aria-hidden="true" class={cn(listing.isFetching && "animate-spin")} />
      {m.common_actions_retry()}
    </Button>
  {:else if listing.data?._tag === "NotConnected"}
    {#if listing.data.canConnect}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || connect.isPending}
        onclick={startConnect}
      >
        {#if connect.isPending}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
        {:else}
          <GithubIcon />
        {/if}
        {m.common_actions_connect_github()}
      </Button>
    {/if}
  {:else}
    {#if accessUrl !== null}
      <Button
        variant="outline"
        size="sm"
        href={accessUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLink aria-hidden="true" />
        {m.apps_github_repository_grant_access()}
      </Button>
    {/if}
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || refresh.isPending}
      onclick={() => refresh.mutate(undefined)}
    >
      <RefreshCw aria-hidden="true" class={cn(refresh.isPending && "animate-spin")} />
      {m.apps_github_repository_refresh()}
    </Button>
  {/if}
  {@render enterByHand()}
{/snippet}

{#if manual}
  <Input
    {id}
    aria-labelledby={labelId}
    bind:value={typed}
    placeholder={m.apps_github_repository_placeholder()}
    class="font-mono"
    autocapitalize="none"
    spellcheck={false}
    {disabled}
  />
  <button
    type="button"
    class="text-[13px] text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-50"
    {disabled}
    onclick={onChooseFromGithub}
  >
    {m.apps_github_repository_choose_from_github()}
  </button>
{:else if listing.isPending}
  <AppGithubTrustDialogCombobox
    {id}
    {labelId}
    searchPlaceholder={m.apps_github_repository_search()}
    disabled
    busy
  >
    {#snippet value()}
      <span class="truncate text-muted-foreground">{m.apps_github_repository_loading()}</span>
    {/snippet}
  </AppGithubTrustDialogCombobox>
{:else if listing.isError}
  {@render notice(null, m.apps_github_repositories_failed())}
{:else if listing.data._tag === "NotConnected"}
  {@render notice(m.apps_github_connect_title(), connectDescription)}
  {#if connect.isError}
    <p class="text-sm text-destructive" role="alert">{m.apps_github_connect_failed()}</p>
  {/if}
{:else if repositories.length === 0}
  {@render notice(null, m.apps_github_repositories_empty())}
{:else}
  <AppGithubTrustDialogCombobox
    {id}
    {labelId}
    searchPlaceholder={m.apps_github_repository_search()}
    {disabled}
    busy={refresh.isPending}
    bind:open
    bind:query
  >
    {#snippet value()}
      {#if picked === null}
        <span class="truncate text-muted-foreground">{m.apps_github_repository_choose()}</span>
      {:else}
        {@render repositoryName(picked)}
      {/if}
    {/snippet}

    {#each matches as repository (repository.repositoryId)}
      <Command.Item
        value={`repository:${repository.repositoryId}`}
        class={COMBOBOX_ITEM_CLASS}
        onSelect={() => choose(repository)}
      >
        {@render repositoryName(repository)}
        {#if repository.repositoryId === picked?.repositoryId}
          <Check class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
      </Command.Item>
    {/each}
    {#if custom !== null}
      <Command.Item value={`use:${custom}`} class={COMBOBOX_ITEM_CLASS} onSelect={enterManually}>
        <PenLine class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate"
          >{m.apps_github_repository_use({ repository: custom })}</span
        >
      </Command.Item>
    {:else if matches.length === 0}
      <p class="px-2 py-1.5 text-[13px] text-muted-foreground">
        {m.common_feedback_no_matches_for({ query: typedQuery })}
      </p>
    {/if}
    <Command.Group heading={m.apps_github_repository_not_listed()} class="p-0">
      <Command.Item
        value="refresh"
        class={COMBOBOX_ITEM_CLASS}
        disabled={refresh.isPending}
        onSelect={() => refresh.mutate(undefined)}
      >
        <RefreshCw
          class={cn("size-3.5 shrink-0 text-muted-foreground", refresh.isPending && "animate-spin")}
          aria-hidden="true"
        />
        {m.apps_github_repository_refresh()}
      </Command.Item>
      {#if accessUrl !== null}
        <Command.LinkItem
          value="grant-access"
          href={accessUrl}
          target="_blank"
          rel="noopener noreferrer"
          class={COMBOBOX_ITEM_CLASS}
        >
          <ExternalLink class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {m.apps_github_repository_grant_access()}
        </Command.LinkItem>
      {/if}
      <Command.Item value="enter-manually" class={COMBOBOX_ITEM_CLASS} onSelect={enterManually}>
        <PenLine class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {m.apps_github_repository_enter_manually()}
      </Command.Item>
    </Command.Group>

    {#snippet status()}
      {#if refresh.isError}
        <p role="alert" class={cn(COMBOBOX_STATUS_CLASS, "text-destructive")}>
          {m.apps_github_repositories_failed()}
        </p>
      {/if}
    {/snippet}
  </AppGithubTrustDialogCombobox>
{/if}
