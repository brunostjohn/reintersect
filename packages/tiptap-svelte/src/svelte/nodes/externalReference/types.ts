import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  GithubSearchFilter,
  GithubSearchResults,
  LinearIssueSearchFilter,
  LinearIssueSearchResults,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";

export type ExternalReferenceProvider = ExternalReferenceTarget["provider"];

export interface ExternalReferenceAdapter {
  onReferenceInserted?: (event: {
    provider: ExternalReferenceProvider;
    source: "paste_url" | "paste_identifier" | "search";
  }) => void;
  settingsHref: (provider: ExternalReferenceProvider) => string | undefined;
  accountSettingsHref: (provider: ExternalReferenceProvider) => string | undefined;
  searchQueryOptions?: (
    query: string,
    filter?: LinearIssueSearchFilter,
  ) => CreateQueryOptions<typeof LinearIssueSearchResults.Type, Error>;
  searchGithubQueryOptions?: (
    query: string,
    filter?: GithubSearchFilter,
  ) => CreateQueryOptions<GithubSearchResults, Error>;
  resolve: (target: ExternalReferenceTarget) => Promise<ExternalReferenceDetails>;
  requestRefresh?: (target: ExternalReferenceTarget) => Promise<void>;
  scopeKey: (provider?: ExternalReferenceProvider) => string;
}

export interface ExternalReferenceProps extends ExternalReferenceAttrs {
  label?: string;
  class?: string;
  editable?: boolean;
}
