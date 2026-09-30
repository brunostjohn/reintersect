import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  GithubSearchFilter,
  GithubSearchResults,
  LinearIssueSearchFilter,
  LinearIssueSearchResults,
  ReintersectCallReferenceDetails,
} from "@reintersect/effect/schema";
import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
import type { ExternalReferenceAttrs, ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";

export type ExternalReferenceProvider = ExternalReferenceTarget["provider"];

export type ReferenceInsertSource = "paste_url" | "paste_identifier" | "paste_recap" | "search";

export type ReferenceInsertMethod = "keyboard" | "pointer" | "escape" | "outside" | "typed_through";

export interface ReferenceInsertedEvent {
  provider: ExternalReferenceProvider;
  source: ReferenceInsertSource;
  display: ReferenceDisplay;
  method?: ReferenceInsertMethod;
  url: string;
}

export interface ResolvedCallShare {
  readonly details: typeof ReintersectCallReferenceDetails.Type;
  readonly timelineOriginMs: number | null;
}

export interface ExternalReferenceAdapter {
  onReferenceInserted?: (event: ReferenceInsertedEvent) => void;
  onReferenceDisplayChanged?: (event: {
    provider: ExternalReferenceProvider;
    from: ReferenceDisplay;
    to: ReferenceDisplay;
    url: string;
  }) => void;
  onReferencePreviewOpened?: (event: {
    provider: ExternalReferenceProvider;
    surface: "chip";
  }) => void;
  onReferenceEmbedPlayed?: (event: { embed: EmbedProvider }) => void;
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
  appOrigins?: ReadonlyArray<string>;
  parseAppUrl?: (url: URL) => ExternalReferenceTarget | undefined;
  shareOrigins?: ReadonlyArray<string>;
  resolveCallShare?: (url: string) => Promise<ResolvedCallShare>;
}

export interface ReferenceFallback {
  readonly title: string;
  readonly description?: string;
  readonly siteName?: string;
  readonly publishedAt?: string;
}

export type ReferenceEditAction = "block" | "link" | "copy" | "remove";

export interface ExternalReferenceProps extends ExternalReferenceAttrs {
  label?: string;
  class?: string;
  editable?: boolean;
  onAction?: (action: ReferenceEditAction) => void;
}
