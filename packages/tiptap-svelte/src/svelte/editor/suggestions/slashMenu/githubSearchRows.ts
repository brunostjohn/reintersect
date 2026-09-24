import type {
  GithubReferenceTarget,
  GithubSearchFilter,
  GithubSearchResults,
} from "@reintersect/effect/schema";
import {
  githubIssueState,
  githubPullRequestState,
} from "#svelte/nodes/externalReference/GithubPresentation.ts";

export interface GithubSearchRow {
  readonly id: string;
  readonly kind: GithubReferenceTarget["kind"];
  readonly target: GithubReferenceTarget;
  readonly title: string;
  readonly repository: string;
  readonly state: string | undefined;
  readonly directory: string | undefined;
}

export const EMPTY_GITHUB_SEARCH_RESULTS: GithubSearchResults = {
  repositories: [],
  issues: [],
  pullRequests: [],
  code: { items: [], unavailable: null },
  truncated: false,
};

const KIND_OF_FILTER: Readonly<
  Record<Exclude<GithubSearchFilter, "all">, GithubReferenceTarget["kind"]>
> = {
  repositories: "repository",
  issues: "issue",
  pull_requests: "pull_request",
  code: "file",
};

const KIND_RANK: Readonly<Record<string, number>> = {
  repository: 0,
  issue: 1,
  pull_request: 2,
  file: 3,
};

const WORD_BOUNDARY = /[^\p{L}\p{N}]+/u;

const fileNameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const directoryOf = (path: string) => {
  const cut = path.lastIndexOf("/");

  return cut === -1 ? undefined : path.slice(0, cut + 1);
};

const rowOf = (
  prefix: string,
  result: Pick<GithubSearchRow, "repository" | "target" | "title">,
  extra?: Partial<GithubSearchRow>,
): GithubSearchRow => ({
  id: `${prefix}-${result.target.identifier}`,
  kind: result.target.kind,
  target: result.target,
  title: result.title,
  repository: result.repository,
  state: undefined,
  directory: undefined,
  ...extra,
});

const allGithubSearchRows = (results: GithubSearchResults): readonly GithubSearchRow[] => [
  ...results.repositories.map((result) => rowOf("repositories", result)),
  ...results.issues.map((result) => rowOf("issues", result, { state: githubIssueState(result) })),
  ...results.pullRequests.map((result) =>
    rowOf("pull-requests", result, { state: githubPullRequestState(result) }),
  ),
  ...results.code.items.map((result) =>
    rowOf("code", result, { title: fileNameOf(result.path), directory: directoryOf(result.path) }),
  ),
];

const matchTextOf = (row: GithubSearchRow) => {
  if (row.kind === "repository") return `${row.title} ${row.repository}`;
  if (row.kind === "file") return `${row.directory ?? ""}${row.title}`;

  return row.title;
};

const rowScore = (row: GithubSearchRow, words: readonly string[]) => {
  const name = row.title.toLocaleLowerCase();
  const text = matchTextOf(row).toLocaleLowerCase();
  const parts = text.split(WORD_BOUNDARY).filter(Boolean);

  return words.reduce((score, word) => {
    if (name.startsWith(word)) return score + 4;
    if (parts.some((part) => part.startsWith(word))) return score + 3;

    return score + (text.includes(word) ? 2 : 0);
  }, 0);
};

const kindRank = (row: GithubSearchRow) => KIND_RANK[row.kind] ?? Object.keys(KIND_RANK).length;

export const githubSearchRows = (
  results: GithubSearchResults,
  filter: GithubSearchFilter = "all",
): readonly GithubSearchRow[] =>
  filter === "all"
    ? allGithubSearchRows(results)
    : allGithubSearchRows(results).filter((row) => row.kind === KIND_OF_FILTER[filter]);

export const rankGithubSearchResults = (
  term: string,
  results: GithubSearchResults,
): readonly GithubSearchRow[] => {
  const words = term.toLocaleLowerCase().split(WORD_BOUNDARY).filter(Boolean);

  return allGithubSearchRows(results)
    .map((row, index) => ({ row, index, score: rowScore(row, words) }))
    .sort(
      (first, second) =>
        second.score - first.score ||
        kindRank(first.row) - kindRank(second.row) ||
        first.index - second.index,
    )
    .map((scored) => scored.row);
};
