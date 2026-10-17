import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import {
  GithubRepositoriesAppTest,
  GithubRepositoriesAppTestLayer,
} from "#testFixtures/githubRepositoriesApp";
import { HostedRepositoryNameTakenError } from "./errors";
import { createGithubRepositoryNamed } from "./githubTarget";

const TARGET = { installationId: "installation-acme", owner: "acme" };

describe("createGithubRepositoryNamed", () => {
  it.effect("moves on to the next free name when the name is taken", () =>
    Effect.gen(function* () {
      const github = yield* GithubRepositoriesAppTest;

      yield* github.takeName("acme", "oncall-handover");

      const created = yield* createGithubRepositoryNamed({
        target: TARGET,
        name: "oncall-handover",
        exactName: false,
      });

      expect(created).toMatchObject({ owner: "acme", name: "oncall-handover-2" });
    }).pipe(Effect.provide(GithubRepositoriesAppTestLayer)),
  );

  it.effect("creates only the exact name and says when it is taken", () =>
    Effect.gen(function* () {
      const github = yield* GithubRepositoriesAppTest;

      yield* github.takeName("acme", "oncall-handover");

      const exit = yield* Effect.exit(
        createGithubRepositoryNamed({ target: TARGET, name: "oncall-handover", exactName: true }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new HostedRepositoryNameTakenError({
            owner: "acme",
            name: "oncall-handover",
            message: "acme already has a repository named oncall-handover",
          }),
        ),
      );
      expect(yield* github.created).toEqual([]);
    }).pipe(Effect.provide(GithubRepositoriesAppTestLayer)),
  );
});
