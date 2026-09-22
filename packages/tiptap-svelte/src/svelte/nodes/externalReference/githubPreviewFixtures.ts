import type { ExternalReferenceAdapter } from "./types";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "@reintersect/effect/schema";
import { GITHUB_STORY_RUN } from "./GithubStoryFixtures";

export type GithubPreviewMode =
  | "populated"
  | "loading"
  | "error"
  | "empty"
  | "disconnected"
  | "cooldown";

export const createGithubPreviewAdapter = (mode: GithubPreviewMode) => {
  const resolve: ExternalReferenceAdapter["resolve"] = () => {
    if (mode === "loading") return new Promise(() => undefined);
    if (mode === "error")
      return Promise.reject(new ExternalReferenceUnavailable({ message: "Fixture unavailable" }));
    if (mode === "empty")
      return Promise.reject(new ExternalReferenceNotFound({ message: "Fixture inaccessible" }));
    if (mode === "disconnected")
      return Promise.reject(new ExternalReferenceDisconnected({ message: "Fixture disconnected" }));
    if (mode === "cooldown")
      return Promise.reject(
        new ExternalReferenceRateLimited({
          message: "Fixture limit",
          retryAt: Date.now() + 60_000,
        }),
      );

    return Promise.resolve(GITHUB_STORY_RUN);
  };
  const adapter: ExternalReferenceAdapter = {
    resolve,
    scopeKey: () => `github-preview-${mode}`,
    githubWorkspaceSettingsHref: "/settings/workspace/integrations",
    queryOptions: (target) => ({
      queryKey: ["github-preview", mode, target.identifier],
      queryFn: () => resolve(target),
      retry: false,
      gcTime: 0,
    }),
  };

  return adapter;
};
