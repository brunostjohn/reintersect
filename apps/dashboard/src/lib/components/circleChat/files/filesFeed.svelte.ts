import type { FilesGrouping } from "./filesGroups";
import type { FilesType } from "./filesModel";
import { Debounced } from "runed";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { useAuthContext } from "$lib/components/authGuard/context";
import { filesQueryType, filesSearchTerm, filesTypeFrom, withFilesType } from "./filesModel";

const SEARCH_DEBOUNCE_MS = 250;

interface CircleFilesOptions {
  readonly teamId: string;
  readonly teamSlug: string;
}

export type FilesLoadState = "ready" | "error" | "loading" | "empty" | "noMatch";

export const useCircleFiles = (options: () => CircleFilesOptions) => {
  const auth = useAuthContext();
  const now = Date.now();

  let picked = $state<FilesType>();
  let search = $state("");
  let grouping = $state<FilesGrouping>("date");

  const settledSearch = new Debounced(() => search, SEARCH_DEBOUNCE_MS);

  const type = $derived(picked ?? filesTypeFrom(page.url.searchParams));
  const searchTerm = $derived(filesSearchTerm(settledSearch.current));
  const context = $derived({ viewerId: auth.memberId, teamSlug: options().teamSlug });
  const fileArgs = $derived({
    teamId: options().teamId,
    type: type === "links" ? undefined : filesQueryType(type),
    search: searchTerm,
  });
  const linkArgs = $derived({ teamId: options().teamId, search: searchTerm });
  const filtered = $derived(searchTerm !== undefined || (type !== "all" && type !== "links"));

  const setType = (next: FilesType) => {
    const url = withFilesType(page.url, next);

    picked = next;

    void goto(`${url.pathname}${url.search}${url.hash}`, {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  };

  return {
    now,
    get teamId() {
      return options().teamId;
    },
    get teamSlug() {
      return options().teamSlug;
    },
    get context() {
      return context;
    },
    get type() {
      return type;
    },
    get search() {
      return search;
    },
    get grouping() {
      return grouping;
    },
    get fileArgs() {
      return fileArgs;
    },
    get linkArgs() {
      return linkArgs;
    },
    get filtered() {
      return filtered;
    },
    setType,
    setSearch: (next: string) => {
      search = next;
    },
    setGrouping: (next: FilesGrouping) => {
      grouping = next;
    },
    clearFilters: () => {
      search = "";
      settledSearch.setImmediately("");

      if (type !== "links") setType("all");
    },
  };
};

export type FilesFeed = ReturnType<typeof useCircleFiles>;
