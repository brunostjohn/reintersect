<script lang="ts">
  import type { ReferenceChipIconProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import {
    grantedDetailsOf,
    integrationAppIdOf,
    isLucideIconName,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import StatusIcon from "#svelte/nodes/blockUi/data/status/StatusIcon.svelte";
  import { LUCIDE_ICONS } from "#svelte/nodes/blockUi/text/icon/lucideIcons.ts";
  import { useIntegrationApp } from "./appAdapter";
  import IntegrationAppMark from "./IntegrationAppMark.svelte";

  const { attrs, details }: ReferenceChipIconProps = $props();

  const granted = $derived(grantedDetailsOf(details));
  const status = $derived(granted?.status);
  const icon = $derived(granted?.icon);
  const Glyph = $derived(icon && isLucideIconName(icon) ? LUCIDE_ICONS[icon] : undefined);
  const app = useIntegrationApp(() =>
    status || Glyph ? undefined : integrationAppIdOf(attrs.identifier),
  );
</script>

{#if status}
  <StatusIcon state={status.state} class="size-3.5" />
{:else if Glyph}
  <Glyph class="size-3.5 shrink-0" aria-hidden="true" data-integration-icon={icon} />
{:else}
  <IntegrationAppMark app={app.current} />
{/if}
