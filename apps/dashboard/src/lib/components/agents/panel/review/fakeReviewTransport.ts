import type {
  CodingReviewFilePatch,
  CodingReviewReady,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
import type { ReviewRequest, ReviewTransport } from "./types.ts";
import {
  REVIEW_STORY_COMMITS,
  REVIEW_STORY_CONTENTS,
  REVIEW_STORY_LARGE_FILES,
  REVIEW_STORY_PATCH,
  storyFileSummary,
  storyHash,
  storyLargePatch,
  storyPatchSections,
} from "./reviewStoryFixtures";

export type ReviewStoryScenario =
  | "populated"
  | "loading"
  | "error"
  | "empty"
  | "asleep"
  | "asleepStored"
  | "expired"
  | "noRepository"
  | "truncated"
  | "patchProblems"
  | "large";

const STORY_REPOSITORY = {
  repositoryId: "925215866",
  fullName: "reintersect/reintersect",
  defaultBranch: "dev",
};

const STORY_STORED_AGE_MS = 42 * 60_000;
const STORY_PATCH_LATENCY_MS = 150;
const STORY_NOT_STORED_PATH = "docs/packages/effect.mdx";
const STORY_FAILED_PATH = "packages/effect/src/ai/adapters/claudeCode/index.ts";

const pending = () => new Promise<never>(() => undefined);

const delayed = <A>(value: A) =>
  new Promise<A>((resolve) => setTimeout(() => resolve(value), STORY_PATCH_LATENCY_MS));

export const fakeReviewTransport = (scenario: ReviewStoryScenario): ReviewTransport => {
  const patch =
    scenario === "large" ? storyLargePatch(REVIEW_STORY_LARGE_FILES) : REVIEW_STORY_PATCH;
  const sections = new Map(
    storyPatchSections(patch).map((section) => [storyFileSummary(section).path, section]),
  );
  const ready = (request: ReviewRequest, empty = false): CodingReviewReady => ({
    _tag: "Ready",
    repositories: [STORY_REPOSITORY],
    repositoryId: STORY_REPOSITORY.repositoryId,
    scope: request.scope,
    commit: request.commit ?? null,
    head: "reintersect/claude-provider-options",
    base: "origin/dev",
    commits: REVIEW_STORY_COMMITS,
    files: empty ? [] : [...sections.values()].map(storyFileSummary),
    truncated: scenario === "truncated",
    revision: storyHash(patch),
  });
  const respond = (request: ReviewRequest): Promise<CodingReviewResponse> => {
    if (scenario === "loading") return pending();
    if (scenario === "error") return Promise.reject(new Error("The review couldn't load"));
    if (scenario === "empty") return Promise.resolve(ready(request, true));
    if (scenario === "asleepStored") {
      return Promise.resolve({ ...ready(request), storedAt: Date.now() - STORY_STORED_AGE_MS });
    }
    if (scenario === "asleep" || scenario === "expired") {
      return Promise.resolve({ _tag: "Unavailable", reason: "sandboxNotRunning" });
    }
    if (scenario === "noRepository") {
      return Promise.resolve({ _tag: "Unavailable", reason: "noRepository" });
    }

    return Promise.resolve(ready(request));
  };
  const answer = (path: string): CodingReviewFilePatch => {
    const section = sections.get(path);

    if (section === undefined) return { path, hash: null, patch: null, state: "missing" };
    if (scenario === "asleepStored" && path === STORY_NOT_STORED_PATH) {
      return { path, hash: storyHash(section), patch: null, state: "notStored" };
    }
    if (scenario === "patchProblems" && path === STORY_NOT_STORED_PATH) {
      return { path, hash: storyHash(section), patch: null, state: "tooLarge" };
    }
    if (scenario === "patchProblems" && path === STORY_FAILED_PATH) {
      return { path, hash: null, patch: null, state: "missing" };
    }

    return { path, hash: storyHash(section), patch: section, state: "ready" };
  };

  return {
    review: respond,
    patches: ({ files }) =>
      delayed({ _tag: "Patches", files: files.map(({ path }) => answer(path)) }),
    file: ({ path }) => {
      const contents = REVIEW_STORY_CONTENTS[path];

      return Promise.resolve(
        contents === undefined
          ? { _tag: "Unavailable", reason: "noRepository" }
          : { _tag: "Contents", ...contents },
      );
    },
    wake: () => Promise.resolve(),
    watch: () => () => undefined,
  };
};
