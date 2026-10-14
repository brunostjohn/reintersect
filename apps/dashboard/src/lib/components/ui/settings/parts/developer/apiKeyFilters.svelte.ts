import type { ApiKeyAccess } from "@reintersect/effect/schema";
import type { ApiKeyStatusFilter } from "./types";
import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
import { useSettingsListSearch } from "$lib/components/ui/settings/parts/list/listSearch.svelte";
import { API_KEY_ACCESS_FILTERS, API_KEY_STATUS_FILTERS } from "./apiKeyTable";

class ApiKeyFiltersState {
  readonly #status = useQueryState(
    "status",
    parseAsStringLiteral(API_KEY_STATUS_FILTERS).withDefault("active"),
  );
  readonly #access = useQueryState("access", parseAsStringLiteral(API_KEY_ACCESS_FILTERS));

  readonly search = useSettingsListSearch();

  get status() {
    return this.#status.current;
  }

  set status(value: ApiKeyStatusFilter) {
    this.#status.current = value;
  }

  get access() {
    return this.#access.current ?? null;
  }

  set access(value: ApiKeyAccess | null) {
    this.#access.current = value;
  }

  get current() {
    return { status: this.status, access: this.access, term: this.search.term };
  }

  get narrowed() {
    return this.status !== "active" || this.access !== null;
  }

  clear = () => {
    this.status = "all";
    this.access = null;
    this.search.clear();
  };
}

export const useApiKeyFilters = () => new ApiKeyFiltersState();

export type { ApiKeyFiltersState };
