<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { IntegrationToolkit, LogoFit } from "$lib/integrations/types";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import { fillStyle, measureLogoFit } from "$lib/integrations/logo-fit";
  import { isBuiltInToolkit, toolkitLogoUrl, toolkitMonogram } from "$lib/integrations/search";

  interface Props {
    toolkit: IntegrationToolkit;
  }

  const { toolkit }: Props = $props();

  let logoFailed = $state(false);
  let logoFit = $state<LogoFit>();

  const group = $derived(toolkit.groups[0]);

  const fitLogo: Attachment<HTMLImageElement> = (image) => {
    const measure = () => {
      logoFit = measureLogoFit(image);
    };

    if (image.complete && image.naturalWidth > 0) measure();
    image.addEventListener("load", measure);

    return () => image.removeEventListener("load", measure);
  };
</script>

<li class="integrations-tile">
  <span
    class="integrations-logo"
    data-fit={logoFailed ? undefined : logoFit?.kind}
    data-plate={!logoFailed && logoFit?.kind === "inset" ? logoFit.plate : undefined}
    data-tile={!logoFailed && logoFit?.kind === "fill" ? logoFit.tile : undefined}
    data-matte={!logoFailed && logoFit?.kind === "fill" && logoFit.matte ? "" : undefined}
    aria-hidden="true"
  >
    {#if logoFailed}
      <span class="integrations-monogram">{toolkitMonogram(toolkit.name)}</span>
    {:else}
      <img
        src={toolkitLogoUrl(toolkit.slug)}
        alt=""
        width="32"
        height="32"
        loading="lazy"
        decoding="async"
        style={logoFit?.kind === "fill" ? fillStyle(logoFit.bounds) : undefined}
        onerror={() => (logoFailed = true)}
        {@attach fitLogo}
      >
    {/if}
  </span>
  <div class="integrations-tile-heading">
    <h3 class="integrations-tile-name">
      {toolkit.name}
      {#if isBuiltInToolkit(toolkit)}
        <span class="integrations-badge">{INTEGRATIONS_COPY.builtInBadge}</span>
      {/if}
    </h3>
    {#if group}
      <p class="integrations-tile-group">{INTEGRATIONS_COPY.groups[group]}</p>
    {/if}
  </div>
  <p class="integrations-tile-description">{toolkit.description}</p>
</li>
