import type { GithubOidcClaims } from "./schemas";
import type { GithubTrustRule } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { deployAccessOf, deploySubjectOf } from "./trust";

const ANY_BRANCH: GithubTrustRule = { ref: null, environment: null, defaultBranch: "main" };

const PINNED_MAIN: GithubTrustRule = { ...ANY_BRANCH, ref: "refs/heads/main" };

const ANY_BRANCH_WITHOUT_DEFAULT: GithubTrustRule = { ...ANY_BRANCH, defaultBranch: null };

const PINNED_TAG: GithubTrustRule = { ...ANY_BRANCH, ref: "refs/tags/v1.0.0" };

const claimsOf = (overrides: Partial<GithubOidcClaims>): GithubOidcClaims => ({
  iss: "https://token.actions.githubusercontent.com",
  aud: "https://api.reintersect.com",
  iat: 0,
  exp: 300,
  repository: "acme/deploys",
  repository_id: "424242",
  ref: "refs/heads/main",
  sha: "0123456789abcdef0123456789abcdef01234567",
  event_name: "push",
  base_ref: "",
  ...overrides,
});

const outcomeOf = (claims: Partial<GithubOidcClaims>, trusts: ReadonlyArray<GithubTrustRule>) =>
  Option.match(deployAccessOf(deploySubjectOf(claimsOf(claims)), trusts), {
    onNone: () => "untrusted",
    onSome: ({ previewOnly }) => (previewOnly ? "preview" : "production"),
  });

describe("deployAccessOf", () => {
  it.each([
    {
      run: "a push to the default branch",
      claims: { event_name: "push", ref: "refs/heads/main" },
      expected: ["production", "production", "preview", "untrusted"],
    },
    {
      run: "a push to another branch",
      claims: { event_name: "push", ref: "refs/heads/feature" },
      expected: ["preview", "untrusted", "preview", "untrusted"],
    },
    {
      run: "a tag push",
      claims: { event_name: "push", ref: "refs/tags/v1.0.0" },
      expected: ["production", "untrusted", "preview", "production"],
    },
    {
      run: "a manual run on the default branch",
      claims: { event_name: "workflow_dispatch", ref: "refs/heads/main" },
      expected: ["production", "production", "preview", "untrusted"],
    },
    {
      run: "a manual run on another branch",
      claims: { event_name: "workflow_dispatch", ref: "refs/heads/feature" },
      expected: ["preview", "untrusted", "preview", "untrusted"],
    },
    {
      run: "a manual run on a tag",
      claims: { event_name: "workflow_dispatch", ref: "refs/tags/v1.0.0" },
      expected: ["production", "untrusted", "preview", "production"],
    },
    {
      run: "a workflow_run on the default branch",
      claims: { event_name: "workflow_run", ref: "refs/heads/main" },
      expected: ["preview", "preview", "preview", "untrusted"],
    },
    {
      run: "an issue_comment on the default branch",
      claims: { event_name: "issue_comment", ref: "refs/heads/main" },
      expected: ["preview", "preview", "preview", "untrusted"],
    },
    {
      run: "a schedule on the default branch",
      claims: { event_name: "schedule", ref: "refs/heads/main" },
      expected: ["preview", "preview", "preview", "untrusted"],
    },
    {
      run: "a merge_group run",
      claims: { event_name: "merge_group", ref: "refs/heads/gh-readonly-queue/main/pr-7-0123" },
      expected: ["preview", "untrusted", "preview", "untrusted"],
    },
    {
      run: "a pull_request into the default branch",
      claims: { event_name: "pull_request", ref: "refs/pull/7/merge", base_ref: "main" },
      expected: ["preview", "preview", "preview", "untrusted"],
    },
    {
      run: "a pull_request_target into the default branch",
      claims: { event_name: "pull_request_target", ref: "refs/heads/main", base_ref: "main" },
      expected: ["preview", "preview", "preview", "untrusted"],
    },
    {
      run: "a release of a tag",
      claims: { event_name: "release", ref: "refs/tags/v1.0.0" },
      expected: ["preview", "untrusted", "preview", "preview"],
    },
  ])(
    "decides $run for any-branch, pinned-branch, legacy and pinned-tag trusts",
    ({ claims, expected }) => {
      expect(
        [ANY_BRANCH, PINNED_MAIN, ANY_BRANCH_WITHOUT_DEFAULT, PINNED_TAG].map((trust) =>
          outcomeOf(claims, [trust]),
        ),
      ).toEqual(expected);
    },
  );

  it("lets a pinned branch deploy production without a stored default branch", () => {
    const pinned = { ...PINNED_MAIN, defaultBranch: null };

    expect(outcomeOf({ event_name: "push", ref: "refs/heads/main" }, [pinned])).toBe("production");
    expect(outcomeOf({ event_name: "schedule", ref: "refs/heads/main" }, [pinned])).toBe("preview");
  });

  it("grants production when any matching trust allows it", () => {
    const trusts = [ANY_BRANCH_WITHOUT_DEFAULT, { ...PINNED_MAIN, ref: "refs/heads/release" }];

    expect(outcomeOf({ ref: "refs/heads/release" }, trusts)).toBe("production");
    expect(outcomeOf({ ref: "refs/heads/main" }, trusts)).toBe("preview");
  });

  it("matches the trust's environment before granting anything", () => {
    const trusts = [{ ...PINNED_MAIN, environment: "production" }];

    expect(outcomeOf({ environment: "production" }, trusts)).toBe("production");
    expect(outcomeOf({ environment: "staging" }, trusts)).toBe("untrusted");
    expect(outcomeOf({}, trusts)).toBe("untrusted");
  });

  it("binds pull requests to their base branch and ignores base_ref on other events", () => {
    expect(
      outcomeOf({ event_name: "pull_request", ref: "refs/pull/7/merge", base_ref: "develop" }, [
        PINNED_MAIN,
      ]),
    ).toBe("untrusted");
    expect(
      outcomeOf({ event_name: "push", ref: "refs/heads/feature", base_ref: "main" }, [PINNED_MAIN]),
    ).toBe("untrusted");
  });

  it("never widens a preview-only grant when it is checked again", () => {
    const grant = { ref: "refs/heads/main", environment: null, baseRef: null, previewOnly: true };

    expect(deployAccessOf(grant, [ANY_BRANCH])).toEqual(Option.some({ previewOnly: true }));
    expect(deployAccessOf({ ...grant, previewOnly: false }, [ANY_BRANCH_WITHOUT_DEFAULT])).toEqual(
      Option.some({ previewOnly: true }),
    );
  });
});

describe("deploySubjectOf", () => {
  it("keeps base_ref only for pull requests and marks non-production events preview-only", () => {
    expect(
      deploySubjectOf(
        claimsOf({ event_name: "pull_request", ref: "refs/pull/7/merge", base_ref: "main" }),
      ),
    ).toEqual({ ref: "refs/pull/7/merge", environment: null, baseRef: "main", previewOnly: true });
    expect(deploySubjectOf(claimsOf({ base_ref: "main", environment: "production" }))).toEqual({
      ref: "refs/heads/main",
      environment: "production",
      baseRef: null,
      previewOnly: false,
    });
  });
});
