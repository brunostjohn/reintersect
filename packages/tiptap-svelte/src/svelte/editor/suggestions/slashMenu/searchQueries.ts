import type { GithubSearchFilter } from "@reintersect/effect/schema";

const searchCommandQuery = (command: string, query: string) => {
  const match = new RegExp(`^${command}(?: +(.*))?$`, "iu").exec(query);

  return match ? (match[1] ?? "") : undefined;
};

export const linearSearchQuery = (query: string) => searchCommandQuery("linear", query);

export const granolaSearchQuery = (query: string) => searchCommandQuery("granola", query);

export const githubSearchQuery = (query: string) => searchCommandQuery("github", query);

export const GITHUB_SEARCH_FILTER_WORDS: Readonly<Record<string, GithubSearchFilter>> = {
  r: "repositories",
  repo: "repositories",
  repos: "repositories",
  i: "issues",
  issue: "issues",
  issues: "issues",
  p: "pull_requests",
  pr: "pull_requests",
  prs: "pull_requests",
  mr: "pull_requests",
  mrs: "pull_requests",
  c: "code",
  code: "code",
  files: "code",
};

export interface GithubSearchRequest {
  readonly filter: GithubSearchFilter;
  readonly term: string;
}

export const githubSearchRequest = (query: string): GithubSearchRequest => {
  const [word = "", ...rest] = query.trim().split(/\s+/u);
  const filter = GITHUB_SEARCH_FILTER_WORDS[word.toLowerCase()];

  return filter === undefined
    ? { filter: "all", term: query.trim() }
    : { filter, term: rest.join(" ") };
};
