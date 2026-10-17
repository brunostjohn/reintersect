import type { GithubRepositoryUnavailableReason } from "./errors";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { GITHUB_REPOSITORIES_APP_SLUG_CONFIG } from "#services/githubRepositoriesApp/index";
import { githubRepositoryFix } from "./githubTarget";

const INSTALL_URL = "https://github.com/apps/reintersect-repositories/installations/new";

const WithSlug = ConfigProvider.fromMap(
  new Map([[GITHUB_REPOSITORIES_APP_SLUG_CONFIG, "reintersect-repositories"]]),
);

const WithoutSlug = ConfigProvider.fromMap(new Map());

const FIXES: ReadonlyArray<{
  readonly reason: GithubRepositoryUnavailableReason;
  readonly url: string | null;
}> = [
  { reason: "app-not-installed", url: INSTALL_URL },
  { reason: "selected-repositories", url: INSTALL_URL },
  { reason: "missing-permission", url: INSTALL_URL },
  { reason: "suspended", url: INSTALL_URL },
  { reason: "not-connected", url: null },
  { reason: "not-organization", url: null },
  { reason: "other-organization", url: null },
  { reason: "not-configured", url: null },
  { reason: "unavailable", url: null },
];

describe("githubRepositoryFix", () => {
  it.effect.each(FIXES)("links $reason to $url", ({ reason, url }) =>
    Effect.gen(function* () {
      expect(yield* githubRepositoryFix(reason)).toEqual({ reason, url });
    }).pipe(Effect.withConfigProvider(WithSlug)),
  );

  it.effect("answers without a link when the app's slug isn't configured", () =>
    Effect.gen(function* () {
      expect(yield* githubRepositoryFix("app-not-installed")).toEqual({
        reason: "app-not-installed",
        url: null,
      });
    }).pipe(Effect.withConfigProvider(WithoutSlug)),
  );
});
