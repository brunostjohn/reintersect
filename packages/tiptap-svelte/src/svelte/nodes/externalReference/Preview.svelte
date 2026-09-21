<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ExternalReferenceAdapter } from "./types";
  import { createQuery } from "@tanstack/svelte-query";
  import { tick } from "svelte";
  import MentionCardSkeleton from "#svelte/nodes/mention/cards/MentionCardSkeleton.svelte";
  import MentionErrorCard from "#svelte/nodes/mention/cards/MentionErrorCard.svelte";
  import MentionUnavailableCard from "#svelte/nodes/mention/cards/MentionUnavailableCard.svelte";
  import LinearIssueCard from "./LinearIssueCard.svelte";
  import { useReferenceCooldown } from "./useReferenceCooldown.svelte.ts";

  interface Props {
    target: ExternalReferenceAttrs;
    adapter: ExternalReferenceAdapter;
  }

  const { target, adapter }: Props = $props();

  const query = createQuery(() => ({
    ...adapter.queryOptions(target),
    refetchOnWindowFocus: false,
  }));
  const errorTag = $derived(query.error && "_tag" in query.error ? query.error._tag : undefined);
  const cooldown = useReferenceCooldown(() => query.error);
  const disconnected = $derived(errorTag === "ExternalReferenceDisconnected");
  const unavailable = $derived(
    errorTag === "ExternalReferenceNotFound" ||
      errorTag === "ExternalReferenceWorkspaceMismatch" ||
      errorTag === "ExternalReferenceInvalidTarget",
  );
  const issue = $derived(disconnected || unavailable ? undefined : query.data);
  let element = $state<HTMLDivElement>();

  const retry = async (button: HTMLButtonElement) => {
    if (cooldown.active || query.isFetching) return;

    const hadFocus = document.activeElement === button;
    await query.refetch();
    await tick();

    if (hadFocus && element?.isConnected && document.activeElement === document.body) {
      element.querySelector<HTMLElement>("button:not([disabled]), a[href]")?.focus();
    }
  };
</script>

<div bind:this={element} aria-live="polite">
  {#if disconnected}
    <MentionUnavailableCard label="Issue unavailable" />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      {#if adapter.linearWorkspaceSettingsHref}
        <a
          class="underline underline-offset-2"
          href={adapter.linearWorkspaceSettingsHref}
          target="_blank"
          rel="noopener noreferrer"
          >Connect or reconnect Linear in workspace settings<span class="sr-only">
            (opens in a new tab)</span
          ></a
        >
        to view this issue.
      {:else}
        Ask a workspace admin to connect or reconnect Linear to view this issue.
      {/if}
    </p>
  {:else if unavailable}
    <MentionUnavailableCard label="Issue unavailable" />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      This issue isn’t available through this workspace’s Linear connection.
    </p>
  {:else if issue}
    <LinearIssueCard {issue} />
    {#if query.isError}
      <p class="px-4 text-xs text-muted-foreground">
        {#if cooldown.message}
          Linear has temporarily limited requests. These details may be out of date.
        {:else}
          Couldn’t refresh. These details may be out of date.
        {/if}
      </p>
      {#if cooldown.message}
        <p class="px-4 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
      {/if}
    {/if}
  {:else if query.isError}
    {#if cooldown.message}
      <p class="px-4 pb-2 pt-4 text-sm font-medium">Linear request limit reached</p>
      <p class="px-4 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
    {:else}
      <MentionErrorCard label="Issue details couldn’t be loaded" />
    {/if}
  {:else}
    <MentionCardSkeleton />
    <p class="sr-only" role="status">Loading issue details…</p>
  {/if}
  {#if query.isError && !(disconnected || unavailable)}
    <button
      type="button"
      disabled={cooldown.active || query.isFetching}
      class="mx-4 mb-3 min-h-11 text-xs underline underline-offset-2 disabled:opacity-60"
      class:mt-1={!!issue}
      onclick={(event) => retry(event.currentTarget)}
    >
      Try again
    </button>
  {/if}
  {#if cooldown.message}
    <span class="sr-only" role="status"
      >{cooldown.active ? "Retry is temporarily unavailable." : "Retry is available."}</span
    >
  {/if}
  {#if !issue}
    <a
      href={target.url}
      target="_blank"
      rel="noopener noreferrer"
      class="mx-4 mb-3 inline-flex items-center gap-1.5 text-xs font-medium underline-offset-2 hover:underline"
    >
      Open in Linear
    </a>
  {/if}
</div>
