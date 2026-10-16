import { Array } from "effect";

export const GITHUB_MUTATION_REJECTION =
  "This GitHub action changes repository content or pull request state, so it is not available through connected apps while coding tools are active. Use CommitChanges and SubmitDraftPullRequest for code and pull requests, and the sandbox gh command for reads and collaboration.";

const GITHUB_READ_PREFIX_PATTERN =
  /^GITHUB_(?:GET|LIST|SEARCH|FIND|FETCH|COMPARE|CHECK|DOWNLOAD|EXPORT|GENERATE)_/;

const GITHUB_COLLABORATION_WRITE_PATTERNS: ReadonlyArray<RegExp> = [
  /^GITHUB_(?:CREATE|UPDATE)_AN?_(?:ISSUE|COMMIT|GIST|DISCUSSION)_COMMENT$/,
  /^GITHUB_(?:CREATE|UPDATE)_A_REVIEW_COMMENT_FOR_A_PULL_REQUEST$/,
  /^GITHUB_CREATE_A_REPLY_FOR_A_REVIEW_COMMENT$/,
  /^GITHUB_CREATE_REACTION_FOR_/,
  /^GITHUB_(?:CREATE|UPDATE|SUBMIT|DISMISS)_A_REVIEW_FOR_A_PULL_REQUEST$/,
  /^GITHUB_(?:REQUEST|REMOVE_REQUESTED)_REVIEWERS_(?:FOR|FROM)_A_PULL_REQUEST$/,
  /^GITHUB_(?:ADD|SET|REMOVE)_(?:LABELS|ASSIGNEES)_(?:TO|FOR|FROM)_AN_ISSUE$/,
  /^GITHUB_REMOVE_(?:A_LABEL|ALL_LABELS)_FROM_AN_ISSUE$/,
  /^GITHUB_(?:CREATE|UPDATE)_AN_ISSUE$/,
  /^GITHUB_(?:CLOSE|LOCK|UNLOCK)_(?:AN_)?ISSUE$/,
  /^GITHUB_ADD_SUB_ISSUE$/,
  /^GITHUB_(?:CREATE|UPDATE)_A_MILESTONE$/,
  /^GITHUB_(?:RE_RUN|RERUN)_/,
  /^GITHUB_CANCEL_(?:A_)?WORKFLOW_RUN$/,
];

export const isGuardedGithubMutation = (toolSlug: string) => {
  const upper = toolSlug.toUpperCase();

  if (!upper.startsWith("GITHUB_")) return false;
  if (GITHUB_READ_PREFIX_PATTERN.test(upper)) return false;
  if (upper.startsWith("GITHUB_DELETE_")) return true;

  return !Array.some(GITHUB_COLLABORATION_WRITE_PATTERNS, (pattern) => pattern.test(upper));
};
