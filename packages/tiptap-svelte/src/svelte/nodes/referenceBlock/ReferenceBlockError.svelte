<script lang="ts">
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import { Predicate } from "effect";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import {
    REFERENCE_DENIED_TAGS,
    useReferenceCooldown,
  } from "#svelte/nodes/externalReference/useReferenceCooldown.svelte.ts";
  import ReferenceBlockTitle from "./ReferenceBlockTitle.svelte";

  interface Props {
    reference: ConnectorReference;
  }

  const { reference }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  const cooldown = useReferenceCooldown(() => reference.error);
  const provider = $derived(reference.attrs.provider);
  const registered = $derived(referenceProviders[provider]);
  const copy = $derived(registered.cardCopy(reference.attrs));
  const errorTag = $derived(
    Predicate.hasProperty(reference.error, "_tag") ? String(reference.error._tag) : undefined,
  );
  const disconnected = $derived(errorTag === "ExternalReferenceDisconnected");
  const denied = $derived(REFERENCE_DENIED_TAGS.has(errorTag));
  const settingsHref = $derived(adapter?.settingsHref(provider));
</script>

<div class="pt-3.5">
  <ReferenceBlockTitle
    title={reference.attrs.title || reference.attrs.identifier}
    href={reference.attrs.url}
  />
</div>

<div class="space-y-1 px-4 pb-1 pt-1.5" aria-live="polite" data-reference-block-state="error">
  {#if cooldown.message}
    <p class="text-[13px] font-medium leading-[1.4] text-foreground">
      {registered.settingsCopy.rateLimited}
    </p>
    <p class="text-[13px] leading-[1.4] text-muted-foreground" aria-live="off">
      {cooldown.message}
    </p>
  {:else}
    <p class="text-[13px] font-medium leading-[1.4] text-foreground">
      {m.editor_references_block_details_failed({ objectName: copy.objectName })}
    </p>
    {#if disconnected && settingsHref}
      <p class="text-[13px] leading-[1.4] text-muted-foreground">
        <a
          class="relative z-10 underline underline-offset-2"
          href={settingsHref}
          target="_blank"
          rel="noopener noreferrer"
          >{registered.settingsCopy.connectAction}</a
        >
        {registered.settingsCopy.connectPurpose}
      </p>
    {:else if disconnected}
      <p class="text-[13px] leading-[1.4] text-muted-foreground">
        {registered.settingsCopy.adminRequired}
      </p>
    {:else if denied}
      <p class="text-[13px] leading-[1.4] text-muted-foreground">{copy.inaccessible}</p>
    {/if}
  {/if}
</div>

<div class="flex flex-col gap-2 px-4 pb-3 pt-1 @sm:flex-row @sm:items-center">
  {#if !(disconnected || denied)}
    <button
      type="button"
      disabled={cooldown.active}
      class="relative z-10 inline-flex min-h-8 items-center self-start rounded-md border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60 [@media(pointer:coarse)]:min-h-11"
      onclick={reference.retry}
    >
      {m.common_actions_try_again()}
    </button>
  {/if}
</div>
