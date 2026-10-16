<script lang="ts">
  import type { ReferenceCardProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import {
    grantedDetailsOf,
    integrationDetailsOf,
    integrationDisplayTitle,
    integrationKindLabel,
    integrationUpdatedAt,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import Status from "#svelte/nodes/blockUi/data/status/Status.svelte";
  import {
    REFERENCE_CARD_OPEN_CLASS,
    REFERENCE_CARD_PHONE_OPEN_CLASS,
    REFERENCE_CARD_SEGMENT_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";
  import { sentenceCase } from "#svelte/nodes/referenceBlock/labels.ts";
  import { useIntegrationApp } from "./appAdapter";
  import IntegrationAppMark from "./IntegrationAppMark.svelte";
  import IntegrationWithheldNotice from "./IntegrationWithheldNotice.svelte";

  const { details }: ReferenceCardProps = $props();

  const isPhone = useIsPhone();
  const integration = $derived(integrationDetailsOf(details));
  const app = useIntegrationApp(() => integration?.appId);

  const granted = $derived(grantedDetailsOf(details));
  const noun = $derived(integrationKindLabel(integration?.identifier ?? ""));
  const source = $derived(app.current?.name ?? sentenceCase(noun));
  const title = $derived(integration ? integrationDisplayTitle(integration) : "");
  const subtitle = $derived(granted?.subtitle?.trim());
  const summary = $derived(granted?.summary.trim());
  const updatedAt = $derived(integrationUpdatedAt(granted?.updatedAt));
  const timestamp = useTimestamp(() => ({ time: updatedAt ?? new Date(0), live: false }));
  const openLabel = $derived(
    app.current
      ? m.common_actions_open_in_provider({ provider: app.current.name })
      : m.common_actions_open(),
  );
</script>

{#snippet openLink(href: string, cls: string, size: string)}
  <a {href} target="_blank" rel="noopener noreferrer" class={cls}>
    {openLabel} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

{#if integration}
  <div
    class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5"
    data-integration-card={integration.access}
  >
    <div class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <a
        href={integration.url}
        target="_blank"
        rel="noopener noreferrer"
        class="flex min-w-0 items-center gap-1.5 {REFERENCE_CARD_SEGMENT_CLASS}"
      >
        <IntegrationAppMark app={app.current} />
        <span class="shrink-0 whitespace-nowrap font-medium">{source}</span>
        {#if subtitle}
          <span class="min-w-0 truncate">{subtitle}</span>
        {/if}
      </a>
      {#if updatedAt}
        <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70"
          >{m.common_status_updated_at({ time: timestamp.time })}</span
        >
      {/if}
    </div>

    <a
      href={integration.url}
      target="_blank"
      rel="noopener noreferrer"
      class="block min-w-0 {REFERENCE_CARD_SEGMENT_CLASS}"
    >
      <p
        class="line-clamp-2 break-words text-[15px] font-medium leading-[1.3] text-foreground"
        data-integration-card-title
      >
        {title}
      </p>
      {#if summary}
        <p class="mt-1.5 line-clamp-3 text-[13px] leading-[1.5] text-muted-foreground">
          {summary}
        </p>
      {/if}
    </a>

    {#if integration.access !== "granted"}
      <IntegrationWithheldNotice access={integration.access} {noun} appName={app.current?.name} />
    {/if}

    <div class="flex flex-wrap items-center gap-x-[7px] gap-y-1 text-xs text-muted-foreground/80">
      {#if granted?.status}
        <span class="min-w-0 max-w-[24ch] text-foreground/85">
          <Status attrs={granted.status} />
        </span>
      {/if}
      {#if !isPhone.current}
        {@render openLink(integration.url, REFERENCE_CARD_OPEN_CLASS, "size-3")}
      {/if}
    </div>

    {#if isPhone.current}
      {@render openLink(integration.url, REFERENCE_CARD_PHONE_OPEN_CLASS, "size-4")}
    {/if}
  </div>
{/if}
