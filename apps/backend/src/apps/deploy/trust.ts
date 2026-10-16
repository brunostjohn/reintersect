import type { GithubOidcClaims } from "./schemas";
import type { GithubDeployAccess, GithubDeploySubject, GithubTrustRule } from "./types";
import { Array, Option, String } from "effect";
import {
  GITHUB_BRANCH_REF_PREFIX,
  GITHUB_PRODUCTION_EVENTS,
  GITHUB_PULL_REQUEST_EVENTS,
  GITHUB_PULL_REQUEST_REF_PREFIX,
  GITHUB_TAG_REF_PREFIX,
} from "./constants";

const isPullRequest = ({ event_name, ref }: GithubOidcClaims) =>
  Array.contains<string>(GITHUB_PULL_REQUEST_EVENTS, event_name) ||
  ref.startsWith(GITHUB_PULL_REQUEST_REF_PREFIX);

export const deploySubjectOf = (claims: GithubOidcClaims) => ({
  ref: claims.ref,
  environment: claims.environment ?? null,
  baseRef: Option.fromNullable(claims.base_ref).pipe(
    Option.filter((baseRef) => String.isNonEmpty(baseRef) && isPullRequest(claims)),
    Option.getOrNull,
  ),
  previewOnly: !Array.contains<string>(GITHUB_PRODUCTION_EVENTS, claims.event_name),
});

const branchRef = (branch: string) => `${GITHUB_BRANCH_REF_PREFIX}${branch}`;

const trustedRef = ({ baseRef, ref }: GithubDeploySubject) =>
  baseRef === null ? ref : branchRef(baseRef);

const trustAllows = (subject: GithubDeploySubject) => (trust: GithubTrustRule) =>
  (trust.ref === null || trust.ref === trustedRef(subject)) &&
  (trust.environment === null || trust.environment === subject.environment);

const anyBranchAllowsProduction = (ref: string) => (defaultBranch: string) =>
  ref === branchRef(defaultBranch) || ref.startsWith(GITHUB_TAG_REF_PREFIX);

const trustAllowsProduction =
  ({ ref }: GithubDeploySubject) =>
  ({ ref: pinnedRef, defaultBranch }: GithubTrustRule) =>
    Option.match(Option.fromNullable(pinnedRef), {
      onSome: (pinned) => pinned === ref,
      onNone: () =>
        Option.exists(Option.fromNullable(defaultBranch), anyBranchAllowsProduction(ref)),
    });

export const deployAccessOf = (
  subject: GithubDeploySubject,
  trusts: ReadonlyArray<GithubTrustRule>,
) =>
  Array.match(Array.filter(trusts, trustAllows(subject)), {
    onEmpty: () => Option.none<GithubDeployAccess>(),
    onNonEmpty: (matching) =>
      Option.some<GithubDeployAccess>({
        previewOnly: subject.previewOnly || !Array.some(matching, trustAllowsProduction(subject)),
      }),
  });

export const needsDefaultBranch = (
  subject: GithubDeploySubject,
  trusts: ReadonlyArray<GithubTrustRule>,
) =>
  !subject.previewOnly &&
  subject.ref.startsWith(GITHUB_BRANCH_REF_PREFIX) &&
  Array.some(trusts, (trust) => trust.ref === null && trustAllows(subject)(trust));
