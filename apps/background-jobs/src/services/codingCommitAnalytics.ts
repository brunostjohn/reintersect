import type { GithubPublishCommit } from "./githubCodingGitData";
import { Array } from "effect";

export const commitAttributionProperties = (
  commits: ReadonlyArray<Pick<GithubPublishCommit, "author" | "message">>,
) => ({
  github_author_commit_count: commits.filter(
    ({ author }) =>
      author.email.endsWith("@users.noreply.github.com") &&
      !author.email.endsWith("[bot]@users.noreply.github.com"),
  ).length,
  account_author_commit_count: commits.filter(
    ({ author }) =>
      !author.email.endsWith("@users.noreply.github.com") &&
      author.email !== "agent@reintersect.com",
  ).length,
  agent_author_commit_count: commits.filter(
    ({ author }) =>
      author.email === "agent@reintersect.com" ||
      author.email.endsWith("[bot]@users.noreply.github.com"),
  ).length,
  co_author_count: Array.reduce(
    commits,
    0,
    (count, { message }) =>
      count + [...message.matchAll(/^Co-authored-by: .+ <[^<>\r\n]+>$/gim)].length,
  ),
});
