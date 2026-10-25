<script lang="ts">
  import type { IntegrationsPageData } from "$lib/integrations/types";
  import { onDestroy } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
  import { CatalogSearch } from "$lib/integrations/catalog-search.svelte";
  import { formatCount, isIntegrationGroupId } from "$lib/integrations/search";
  import { copyLinkHref } from "$lib/seo/segments";
  import ToolkitTile from "./ToolkitTile.svelte";
  import "$lib/components/cta/cta.css";
  import "./catalog.css";

  interface Props {
    catalog: IntegrationsPageData;
  }

  const { catalog }: Props = $props();

  const search = new CatalogSearch(() => catalog);

  let catalogElement = $state<HTMLElement>();

  const results = $derived(search.results);

  const revealCatalog = () => {
    if (catalogElement && catalogElement.getBoundingClientRect().top < 0) {
      catalogElement.scrollIntoView({ block: "start" });
    }
  };

  const searchFor = (query: string) => {
    search.search(query);
    revealCatalog();
  };

  const chooseCategory = (value: string) => {
    search.choose(isIntegrationGroupId(value) ? value : null);
    revealCatalog();
  };

  onDestroy(() => search.dispose());
</script>

<section id="apps" class="integrations-section" aria-labelledby="integrations-catalog">
  <div class="integrations-section-lead">
    <h2 id="integrations-catalog">{INTEGRATIONS_COPY.catalogHeading(catalog.countLabel)}</h2>
    <p>{INTEGRATIONS_COPY.catalogLine}</p>
  </div>
  <div bind:this={catalogElement} class="integrations-catalog">
    <div class="integrations-toolbar">
      <div class="integrations-bar">
        <div class="integrations-field integrations-search">
          <label for="integrations-search" class="sr-only">{INTEGRATIONS_COPY.searchLabel}</label>
          <Icon id="search" size={16} />
          <input
            id="integrations-search"
            type="search"
            autocomplete="off"
            spellcheck="false"
            placeholder={INTEGRATIONS_COPY.searchPlaceholder(catalog.countLabel)}
            bind:value={() => search.query, searchFor}
            onfocus={() => search.prefetch()}
          >
        </div>
        <div class="integrations-field integrations-category">
          <label for="integrations-category" class="sr-only"
            >{INTEGRATIONS_COPY.categoryLabel}</label
          >
          <select
            id="integrations-category"
            bind:value={() => search.category ?? "", chooseCategory}
          >
            <option value="">{INTEGRATIONS_COPY.allCategories}</option>
            {#each catalog.groups as group (group.id)}
              <option value={group.id}>
                {INTEGRATIONS_COPY.groups[group.id]}
                ({formatCount(group.count)})
              </option>
            {/each}
          </select>
          <Icon id="chevron-down" size={16} />
        </div>
        <p class="integrations-results" aria-live="polite" aria-atomic="true">
          {results === null ? "" : INTEGRATIONS_COPY.results(results)}
        </p>
      </div>
    </div>

    {#if search.empty}
      <p class="integrations-empty">
        {#each INTEGRATIONS_COPY.empty(search.query.trim()) as segment, index (index)}
          {#if typeof segment === "string"}
            {segment}
          {:else}
            <a href={copyLinkHref(segment.target)} class="cta-link">{segment.text}</a>
          {/if}
        {/each}
      </p>
    {:else}
      <ul class="integrations-grid" aria-labelledby="integrations-catalog" aria-busy={search.busy}>
        {#each search.tiles as toolkit (toolkit.slug)}
          <ToolkitTile {toolkit} />
        {/each}
      </ul>
    {/if}

    {#if search.hasMore}
      <button
        type="button"
        class="cta-button integrations-more"
        data-tone="quiet"
        onclick={() => search.showMore()}
      >
        {INTEGRATIONS_COPY.showMore}
      </button>
    {/if}
  </div>
</section>
