<script lang="ts">
  import type { ExternalReferenceAdapter } from "./types";
  import type { ConnectorReference } from "./useConnectorReference.svelte.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { withoutTypographicDashes } from "@reintersect/effect/schema/singleLineText";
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
  const copy = $derived(registered.cardCopy(reference.attrs));
  const objectName = $derived(copy.objectName);
  const typeLabel = $derived(registered.typeLabel(reference.attrs));
  const identity = $derived(
    registered.chip({
      attrs: { ...reference.attrs, title: null },
      details: undefined,
      state: undefined,
    }).text,
  );
  const pending = $derived(m.editor_references_preview_pending({ typeLabel }));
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
    <MentionUnavailableCard label={m.editor_references_preview_unavailable({ objectName })} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      {#if settingsHref}
        <a
          class="underline underline-offset-2"
          href={settingsHref}
          target="_blank"
          rel="noopener noreferrer"
          ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{settings.connectAction}<span
            class="sr-only"
          >
            {m.common_a11y_opens_in_new_tab()}</span
          ></a
        >
        {settings.connectPurpose}
      {:else}
        {settings.adminRequired}
      {/if}
    </p>
  {:else if unavailable}
    <MentionUnavailableCard label={m.editor_references_preview_unavailable({ objectName })} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">{copy.inaccessible}</p>
  {:else if reference.status === "removed"}
    <MentionUnavailableCard label={m.editor_references_preview_removed({ objectName })} />
    <p class="px-4 pb-3 text-xs text-muted-foreground">
      {copy.removed}
      {#if copy.removedSettings && settingsHref}
        <a
          class="underline underline-offset-2"
          href={settingsHref}
          target="_blank"
          rel="noopener noreferrer"
          ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.editor_references_preview_check_settings({ provider: providerName })}<span
            class="sr-only"
          >
            {m.common_a11y_opens_in_new_tab()}</span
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
      <MentionErrorCard label={m.editor_references_preview_load_failed({ objectName })} />
    {/if}
  {:else if reference.fetching}
    {@render known(undefined)}
    <p class="flex items-center gap-1.5 px-4 pb-1 text-xs text-muted-foreground">
      <LoaderCircle class="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      {m.editor_references_preview_fetching({ provider: providerName })}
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
      {m.common_actions_try_again()}
    </button>
  {/if}
  {#if cooldown.message}
    <span class="sr-only" role="status"
      >{cooldown.active
        ? m.editor_references_retry_temporarily_unavailable()
        : m.common_feedback_retry_is_available()}</span
    >
  {/if}
  {#if !Card}
    <a
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      class="mx-4 mb-3 inline-flex items-center gap-1.5 text-xs font-medium underline-offset-2 hover:underline"
    >
      {m.common_actions_open_in_provider({ provider: providerName })}
    </a>
  {/if}
</div>
