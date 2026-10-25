import type { IntegrationGroupId } from "$lib/copy/integrations";
import type { IntegrationsCatalogIndex, IntegrationToolkit } from "./types";
import { base } from "$app/paths";
import { captureIntegrationsSearched } from "$lib/analytics/landing-events";
import { analyticsQuery, INTEGRATIONS_PAGE_SIZE, normalizeQuery, searchToolkits } from "./search";

type CatalogStatus = "idle" | "loading" | "ready" | "failed";

interface CatalogSearchSource {
  toolkits: readonly IntegrationToolkit[];
  total: number;
}

const CAPTURE_DELAY_MS = 800;

const MIN_CAPTURED_QUERY = 2;

const fetchCatalogIndex = async () => {
  const response = await fetch(`${base}/integrations/catalog.json`);
  if (!response.ok) throw new Error(`Catalog index failed with ${response.status}`);

  const index: IntegrationsCatalogIndex = await response.json();
  return index.toolkits;
};

export class CatalogSearch {
  readonly #source: () => CatalogSearchSource;
  #index = $state<readonly IntegrationToolkit[] | null>(null);
  #status = $state<CatalogStatus>("idle");
  #pending: Promise<void> | null = null;
  #captureTimer: ReturnType<typeof setTimeout> | undefined;

  #query = $state("");
  #category = $state<IntegrationGroupId | null>(null);
  #limit = $state(INTEGRATIONS_PAGE_SIZE);

  readonly #filtering = $derived(normalizeQuery(this.#query) !== "" || this.#category !== null);
  readonly #matches: readonly IntegrationToolkit[];
  readonly #tiles: readonly IntegrationToolkit[];

  constructor(source: () => CatalogSearchSource) {
    this.#source = source;
    this.#matches = $derived(
      searchToolkits({
        toolkits: this.#index ?? this.#source().toolkits,
        query: this.#query,
        category: this.#category,
      }),
    );
    this.#tiles = $derived(this.#matches.slice(0, this.#limit));
  }

  get query() {
    return this.#query;
  }

  get category() {
    return this.#category;
  }

  get tiles() {
    return this.#tiles;
  }

  get busy() {
    return this.#status === "loading";
  }

  get results() {
    return this.#filtering && this.#status === "ready" ? this.#matches.length : null;
  }

  get hasMore() {
    if (this.#status === "ready") return this.#matches.length > this.#limit;

    return !this.#filtering && this.#source().total > this.#limit;
  }

  get empty() {
    return this.#matches.length === 0 && (this.#status === "ready" || this.#status === "failed");
  }

  prefetch() {
    void this.#load();
  }

  search(query: string) {
    this.#query = query;
    this.#limit = INTEGRATIONS_PAGE_SIZE;
    this.prefetch();
    this.#scheduleCapture();
  }

  choose(category: IntegrationGroupId | null) {
    this.#category = category;
    this.#limit = INTEGRATIONS_PAGE_SIZE;
    clearTimeout(this.#captureTimer);
    void this.#load().then(() => this.#capture());
  }

  showMore() {
    void this.#load().then(() => {
      this.#limit += INTEGRATIONS_PAGE_SIZE;
    });
  }

  dispose() {
    clearTimeout(this.#captureTimer);
  }

  #load() {
    if (this.#status === "ready") return Promise.resolve();

    this.#pending ??= this.#fetchIndex();
    return this.#pending;
  }

  async #fetchIndex() {
    this.#status = "loading";

    try {
      this.#index = await fetchCatalogIndex();
      this.#status = "ready";
    } catch {
      this.#status = "failed";
      this.#pending = null;
    }
  }

  #scheduleCapture() {
    clearTimeout(this.#captureTimer);
    if (analyticsQuery(this.#query).length < MIN_CAPTURED_QUERY) return;

    this.#captureTimer = setTimeout(() => {
      void this.#load().then(() => this.#capture());
    }, CAPTURE_DELAY_MS);
  }

  #capture() {
    captureIntegrationsSearched({
      query: analyticsQuery(this.#query),
      category: this.#category,
      results: this.#matches.length,
    });
  }
}
