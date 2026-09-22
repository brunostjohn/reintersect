import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  LinearIssueSearchFilter,
  LinearIssueSearchResults,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";

export interface ExternalReferenceAdapter {
  onReferenceInserted?: (event: {
    provider: ExternalReferenceTarget["provider"];
    source: "paste_url" | "paste_identifier" | "search";
  }) => void;
  linearAccountSettingsHref?: string;
  linearWorkspaceSettingsHref?: string;
  githubWorkspaceSettingsHref?: string;
  searchQueryOptions?: (
    query: string,
    filter?: LinearIssueSearchFilter,
  ) => CreateQueryOptions<typeof LinearIssueSearchResults.Type, Error>;
  queryOptions: (
    target: ExternalReferenceTarget,
  ) => CreateQueryOptions<ExternalReferenceDetails, Error>;
  resolve: (target: ExternalReferenceTarget) => Promise<ExternalReferenceDetails>;
  scopeKey: (provider?: ExternalReferenceTarget["provider"]) => string;
}

export interface ExternalReferenceProps extends ExternalReferenceAttrs {
  label?: string;
  class?: string;
  editable?: boolean;
}
