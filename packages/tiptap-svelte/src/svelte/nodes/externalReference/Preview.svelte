<script lang="ts">
  import type { ExternalReferenceAdapter } from "./types";
  import type { ConnectorReference } from "./useConnectorReference.svelte.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { withoutTypographicDashes } from "@reintersect/effect/schema";
  import { Predicate } from "effect";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import MentionErrorCard from "#svelte/nodes/mention/cards/MentionErrorCard.svelte";
  import MentionUnavailableCard from "#svelte/nodes/mention/cards/MentionUnavailableCard.svelte";
  import { REFERENCE_DENIED_TAGS, useReferenceCooldown } from "./useReferenceCooldown.svelte.ts";

  interface Props {
    reference: ConnectorReference;
    adapter: ExternalReferenceAdapter | undefined;
    fallbackTitle: string;
  }

  const { reference, adapter, fallbackTitle }: Props = $props();

  const provider = $derived(reference.target?.provider ?? "linear");
  const registered = $derived(referenceProviders[provider]);
  const providerName = $derived(registered.label);
  const settings = $derived(registered.settingsCopy);
  const copy = $derived(registered.cardCopy);
  const objectName = $derived(copy.objectName);
  const typeLabel = $derived(registered.typeLabel(reference.attrs));
  const identity = $derived(
    registered.chip({
      attrs: { ...reference.attrs, title: null },
      details: undefined,
      state: undefined,
    }).text,
  );
  const pending = $derived(`We don’t have the details for this ${typeLabel} yet.`);
  const settingsHref = $derived(adapter?.settingsHref(provider));
  const errorTag = $derived(
    Predicate.hasProperty(reference.error, "_tag") ? String(reference.error._tag) : undefined,
  );
  const cooldown = useReferenceCooldown(() => reference.error);
  const disconnected = $derived(errorTag === "ExternalReferenceDisconnected");
  const unavailable = $derived(REFERENCE_DENIED_TAGS.has(errorTag));
  const details = $derived(reference.navigationDetails);
  const Card = $derived(
    reference.status === "ready" && details ? referenceProviders[details.provider].Card : undefined,
  );
  const title = $derived(withoutTypographicDashes(reference.recordTitle ?? fallbackTitle));
  const address = $derived(details?.url ?? reference.target?.url ?? "");
  const retryable = $derived(
    reference.status === "error" && !(disconnected || unavailable) && adapter !== undefined,
  );
  let element = $state<HTMLDivElement>();
  let restoreFocus = $state(false);

  const retry = (button: HTMLButtonElement) => {
    if (cooldown.active) return;

    restoreFocus = document.activeElement === button;
    reference.retry();
  };

  $effect(() => {
    if (!restoreFocus) return;

    const { status } = reference;

    if (element?.isConnected && document.activeElement === document.body) {
      element.querySelector<HTMLElement>("button:not([disabled]), a[href]")?.focus();
    }
    if (status === "ready" || status === "removed" || status === "error") restoreFocus = false;
  });
</script>

{#snippet known(note: string | undefined)}
  <div class="min-w-0 space-y-1 px-4 pb-3 pt-4">
    <p class="truncate text-sm font-medium leading-tight">{title}</p>
    <p class="truncate text-xs leading-tight text-muted-foreground">{note ?? identity}</p>
  </div>
{/snippet}

<div bind:this={element} aria-live="polite">
  {#if disconnected}
    <MentionUnavailableCard label={`${objectName} unavailable`} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      {#if settingsHref}
        <a
          class="underline underline-offset-2"
          href={settingsHref}
          target="_blank"
          rel="noopener noreferrer"
          >{settings.connectAction}<span class="sr-only"> (opens in a new tab)</span></a
        >
        {settings.connectPurpose}
      {:else}
        {settings.adminRequired}
      {/if}
    </p>
  {:else if unavailable}
    <MentionUnavailableCard label={`${objectName} unavailable`} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">{copy.inaccessible}</p>
  {:else if reference.status === "removed"}
    <MentionUnavailableCard label={`${objectName} removed`} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      {copy.removed}
      {#if copy.removedSettings && settingsHref}
        <a
          class="underline underline-offset-2"
          href={settingsHref}
          target="_blank"
          rel="noopener noreferrer"
          >Check {providerName} in workspace settings<span class="sr-only">
            (opens in a new tab)</span
          ></a
        >
      {/if}
    </p>
  {:else if Card && details}
    <Card {details} />
  {:else if reference.status === "error"}
    {#if cooldown.message}
      <p class="px-4 pb-2 pt-4 text-sm font-medium">{settings.rateLimited}</p>
      <p class="px-4 text-xs text-muted-foreground" aria-live="off">{cooldown.message}</p>
    {:else}
      <MentionErrorCard label={`${objectName} details couldn’t be loaded`} />
    {/if}
  {:else if reference.fetching}
    {@render known(undefined)}
    <p class="flex items-center gap-1.5 px-4 pb-1 text-xs text-muted-foreground">
      <LoaderCircle class="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      Fetching from {providerName}
    </p>
  {:else if reference.status === "loading"}
    {@render known(undefined)}
  {:else}
    {@render known(pending)}
  {/if}
  {#if retryable}
    <button
      type="button"
      disabled={cooldown.active}
      class="mx-4 mb-3 min-h-11 text-xs underline underline-offset-2 disabled:opacity-60"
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
  {#if !Card}
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      class="mx-4 mb-3 inline-flex items-center gap-1.5 text-xs font-medium underline-offset-2 hover:underline"
    >
      Open in {providerName}
    </a>
  {/if}
</div>
