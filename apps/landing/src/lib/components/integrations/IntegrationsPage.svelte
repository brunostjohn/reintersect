<script lang="ts">
  import type { IntegrationsPageData } from "$lib/integrations/types";
  import CloseSection from "$lib/components/after/CloseSection.svelte";
  import HomeFooter from "$lib/components/homepage/HomeFooter.svelte";
  import HomeHeader from "$lib/components/homepage/HomeHeader.svelte";
  import DevelopersSection from "$lib/components/integrations/developers/DevelopersSection.svelte";
  import SkipLink from "$lib/components/SkipLink.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import BuiltInSection from "./BuiltInSection.svelte";
  import CatalogSection from "./CatalogSection.svelte";
  import HistorySection from "./HistorySection.svelte";
  import "$lib/components/homepage/surface.css";
  import "./integrations.css";

  interface Props {
    catalog: IntegrationsPageData;
  }

  const { catalog }: Props = $props();
</script>

<div class="homepage-surface">
  <SkipLink />
  <HomeHeader surface="nav" />
  <main id="main" class="integrations-main" aria-labelledby="integrations-title">
    <div class="integrations-page">
      <div class="integrations-intro">
        <h1 id="integrations-title">{INTEGRATIONS_COPY.heading}</h1>
        <p>{INTEGRATIONS_COPY.line(catalog.countLabel)}</p>
      </div>

      <HistorySection />

      <BuiltInSection />

      <DevelopersSection />

      <CatalogSection {catalog} />
    </div>

    <CloseSection surface="integrations" />
  </main>
  <HomeFooter suspended={false} />
</div>
