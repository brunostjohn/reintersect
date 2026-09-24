import type { HttpClient } from "@effect/platform";
import type { CodingRepositorySummary } from "#types/codingRepositories";
import { HttpClientResponse } from "@effect/platform";
import { Array, Effect, Option, Schema } from "effect";
import {
  GITHUB_SEARCH_RESULT_LIMIT,
  type GithubSearchFilter,
  githubFileLanguage,
  githubIssueStateReason,
  parseGithubReferenceUrl,
} from "#schema/externalReferences/github";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { readGithubReferenceResponse } from "./http";
import { boundedCount, boundedText } from "./response";

const GITHUB_SEARCH_TEXT_LIMIT = 256;
const GITHUB_SEARCH_QUALIFIER_BUDGET = 256;

const NullableText = Schema.NullOr(Schema.String);
const OptionalText = Schema.optional(NullableText);
const SearchUser = Schema.optional(
  Schema.NullOr(Schema.Struct({ login: Schema.String, avatar_url: OptionalText })),
);

const IssueSearchItem = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  state: Schema.Literal("open", "closed"),
  state_reason: OptionalText,
  html_url: Schema.String,
  user: SearchUser,
  comments: Schema.optional(Schema.NullOr(Schema.Number)),
  updated_at: OptionalText,
  draft: Schema.optional(Schema.NullOr(Schema.Boolean)),
  pull_request: Schema.optional(Schema.NullOr(Schema.Struct({ merged_at: OptionalText }))),
});

export const GithubIssueSearchResponse = Schema.Struct({
  total_count: Schema.optional(Schema.NullOr(Schema.Number)),
  incomplete_results: Schema.optional(Schema.NullOr(Schema.Boolean)),
  items: Schema.Array(IssueSearchItem),
});

const CodeSearchItem = Schema.Struct({
  name: Schema.String,
  path: Schema.String,
  html_url: Schema.String,
  repository: Schema.Struct({
    full_name: Schema.String,
    default_branch: OptionalText,
  }),
});

export const GithubCodeSearchResponse = Schema.Struct({
  total_count: Schema.optional(Schema.NullOr(Schema.Number)),
  incomplete_results: Schema.optional(Schema.NullOr(Schema.Boolean)),
  items: Schema.Array(CodeSearchItem),
});

export interface GithubSearchScopeOptions {
  readonly accountLogin: string | null;
  readonly repositoryFullNames: ReadonlyArray<string>;
}

export const githubSearchScope = ({
  accountLogin,
  repositoryFullNames,
}: GithubSearchScopeOptions) => {
  const qualifiers = Array.map(repositoryFullNames, (name) => `repo:${name}`).join(" ");

  if (qualifiers.length > 0 && qualifiers.length <= GITHUB_SEARCH_QUALIFIER_BUDGET)
    return qualifiers;

  return accountLogin === null ? null : `org:${accountLogin}`;
};

const searchUrl = (path: string, query: string) => {
  const params = new URLSearchParams({
    q: query,
    per_page: String(GITHUB_SEARCH_RESULT_LIMIT),
  });

  return `${GITHUB_API_BASE}${path}?${params.toString()}`;
};

const repositoryNameOf = (target: { readonly owner: string; readonly repo: string }) =>
  `${target.owner}/${target.repo}`;

const withinLinkedSet = (linked: ReadonlySet<string>, repository: string) =>
  linked.size === 0 || linked.has(repository.toLowerCase());

export interface GithubRepositorySearchOptions {
  readonly repositories: ReadonlyArray<CodingRepositorySummary>;
  readonly term: string;
}

export const githubRepositoryMatches = ({ repositories, term }: GithubRepositorySearchOptions) => {
  const needle = term.toLowerCase();
  const matched = Array.filter(
    repositories,
    (repository) =>
      needle.length === 0 ||
      repository.fullName.toLowerCase().includes(needle) ||
      repository.name.toLowerCase().includes(needle),
  );

  return {
    truncated: matched.length > GITHUB_SEARCH_RESULT_LIMIT,
    items: Array.filterMap(Array.take(matched, GITHUB_SEARCH_RESULT_LIMIT), (repository) =>
      Option.map(
        Option.filter(
          Option.fromNullable(parseGithubReferenceUrl(`https://github.com/${repository.fullName}`)),
          (target) => target.kind === "repository",
        ),
        (target) => ({
          target,
          repository: repository.fullName,
          title: repository.name,
          description: null,
          private: repository.private,
          defaultBranch: boundedText(repository.defaultBranch),
        }),
      ),
    ),
  };
};

interface ReadIssueSearchOptions {
  readonly client: HttpClient.HttpClient;
  readonly linked: ReadonlySet<string>;
  readonly query: string;
}

const issueSearchResult = (item: typeof IssueSearchItem.Type) => {
  const target = parseGithubReferenceUrl(item.html_url);

  if (target?.kind !== "issue" || target.number !== item.number) return Option.none();

  return Option.some({
    target,
    repository: repositoryNameOf(target),
    title: item.title.slice(0, GITHUB_SEARCH_TEXT_LIMIT),
    state: item.state,
    stateReason: githubIssueStateReason(item.state_reason),
    author: boundedText(item.user?.login),
    updatedAt: item.updated_at ?? null,
    commentCount: boundedCount(item.comments),
  });
};

const pullRequestSearchResult = (item: typeof IssueSearchItem.Type) => {
  const target = parseGithubReferenceUrl(item.html_url);

  if (target?.kind !== "pull_request" || target.number !== item.number) return Option.none();

  return Option.some({
    target,
    repository: repositoryNameOf(target),
    title: item.title.slice(0, GITHUB_SEARCH_TEXT_LIMIT),
    state: item.pull_request?.merged_at ? ("merged" as const) : item.state,
    draft: item.draft ?? null,
    author: boundedText(item.user?.login),
    updatedAt: item.updated_at ?? null,
  });
};

const readIssueSearchBody = Effect.fn("GithubReferences.readIssueSearchBody")(function* (
  client: HttpClient.HttpClient,
  query: string,
) {
  return yield* client
    .get(searchUrl("/search/issues", query))
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(GithubIssueSearchResponse)),
    );
});

const isPullRequestItem = (item: typeof IssueSearchItem.Type) =>
  item.pull_request !== null && item.pull_request !== undefined;

const searchLeaf = <Result extends { readonly repository: string }>(
  body: typeof GithubIssueSearchResponse.Type | typeof GithubCodeSearchResponse.Type,
  items: ReadonlyArray<Result>,
) => ({
  items: Array.take(items, GITHUB_SEARCH_RESULT_LIMIT),
  truncated: body.incomplete_results === true || items.length < body.items.length,
});

export const readGithubIssueSearch = Effect.fn("GithubReferences.readIssueSearch")(function* ({
  client,
  linked,
  query,
}: ReadIssueSearchOptions) {
  const body = yield* readIssueSearchBody(client, query);

  return searchLeaf(
    body,
    Array.filterMap(body.items, (item) =>
      isPullRequestItem(item)
        ? Option.none()
        : Option.filter(issueSearchResult(item), (result) =>
            withinLinkedSet(linked, result.repository),
          ),
    ),
  );
});

export const readGithubPullRequestSearch = Effect.fn("GithubReferences.readPullRequestSearch")(
  function* ({ client, linked, query }: ReadIssueSearchOptions) {
    const body = yield* readIssueSearchBody(client, query);

    return searchLeaf(
      body,
      Array.filterMap(body.items, (item) =>
        isPullRequestItem(item)
          ? Option.filter(pullRequestSearchResult(item), (result) =>
              withinLinkedSet(linked, result.repository),
            )
          : Option.none(),
      ),
    );
  },
);

interface ReadCodeSearchOptions {
  readonly client: HttpClient.HttpClient;
  readonly linked: ReadonlySet<string>;
  readonly query: string;
}

const codeSearchResult = (item: typeof CodeSearchItem.Type) => {
  const indexed = parseGithubReferenceUrl(item.html_url);
  const ref =
    item.repository.default_branch ?? (indexed?.kind === "file" ? indexed.ref : undefined);

  if (ref === undefined || ref === null) return Option.none();

  const target = parseGithubReferenceUrl(
    `https://github.com/${item.repository.full_name}/blob/${ref}/${item.path}`,
  );

  if (target?.kind !== "file") return Option.none();

  return Option.some({
    target,
    repository: repositoryNameOf(target),
    title: item.name.slice(0, GITHUB_SEARCH_TEXT_LIMIT),
    path: target.path,
    ref: target.ref,
    language: githubFileLanguage(target.path),
  });
};

export const readGithubCodeSearch = Effect.fn("GithubReferences.readCodeSearch")(function* ({
  client,
  linked,
  query,
}: ReadCodeSearchOptions) {
  const body = yield* client
    .get(searchUrl("/search/code", query))
    .pipe(
      Effect.flatMap(readGithubReferenceResponse),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(GithubCodeSearchResponse)),
    );
  return searchLeaf(
    body,
    Array.filterMap(body.items, (item) =>
      Option.filter(codeSearchResult(item), (result) => withinLinkedSet(linked, result.repository)),
    ),
  );
});

export const githubSearchWants = (filter: GithubSearchFilter, kind: GithubSearchFilter) =>
  filter === "all" || filter === kind;
