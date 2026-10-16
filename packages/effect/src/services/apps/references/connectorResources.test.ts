import type { ResolveIntegrationReferenceTargetOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { ExternalReferenceUnavailable } from "#schema/externalReferences/index";
import { ConnectorResources } from "#services/connectorResources/index";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { ReferenceProvidersTestLayer } from "#testFixtures/references";
import { AppReferences } from "./service";

const TARGET = {
  provider: "integration" as const,
  appId: "app_deploys",
  kind: "deployment",
  externalId: "dpl_1",
  identifier: "app_deploys:deployment:dpl_1",
  url: "https://deploys.example.com/acme/web/dpl_1",
};

const DETAILS = {
  ...TARGET,
  title: "Deploy dpl_1",
  description: "Ready in production",
  access: "granted" as const,
  summary: "Ready in production",
};

const SESSION = { memberId: "member_1", orgId: "org_1", userId: "user_1" };

const providers = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(GithubReferences, {} as never),
  Layer.succeed(GranolaReferences, {} as never),
  Layer.succeed(LinearIssues, {} as never),
  ReferenceProvidersTestLayer,
);

const resolveWith = (appReferences: Layer.Layer<never> | Layer.Layer<AppReferences>) =>
  Effect.flatMap(ConnectorResources, (resources) =>
    resources.resolveExternalReference({ orgId: "org_1", target: TARGET, session: SESSION }),
  ).pipe(
    Effect.provide(
      ConnectorResources.Default.pipe(Layer.provide(Layer.merge(providers, appReferences))),
    ),
    Effect.exit,
  );

describe("ConnectorResources integration arm", () => {
  it.effect("resolves an app reference through AppReferences as the requesting member", () =>
    Effect.gen(function* () {
      const calls: Array<ResolveIntegrationReferenceTargetOptions> = [];
      const exit = yield* resolveWith(
        Layer.succeed(
          AppReferences,
          AppReferences.make({
            resolveUrls: () => Effect.die("unused"),
            search: () => Effect.die("unused"),
            resolveTarget: (options) =>
              Effect.sync(() => {
                calls.push(options);

                return { details: DETAILS, target: TARGET };
              }),
          }),
        ),
      );

      expect(exit).toStrictEqual(Exit.succeed({ details: DETAILS, target: TARGET }));
      expect(calls).toStrictEqual([
        { organizationId: "org_1", target: TARGET, memberId: "member_1" },
      ]);
    }),
  );

  it.effect("answers unavailable where app references are not wired", () =>
    Effect.gen(function* () {
      const exit = yield* resolveWith(Layer.empty);

      expect(exit).toStrictEqual(
        Exit.fail(
          new ExternalReferenceUnavailable({ message: "App references can't be resolved here." }),
        ),
      );
    }),
  );
});
