import type { AnyApp } from "@reintersect/sdk/app";
import type { HostTreeValidator } from "#cli/checks/hostCatalog";
import type { CheckedApp, CheckInput, Findings, SourceFile } from "#cli/checks/types";
import { manifestOf } from "@reintersect/sdk/app";
import { Effect, Either, Option, Schema } from "effect";
import { HostCatalog } from "#cli/checks/hostCatalog";
import { blockTreeIssues } from "#components/__tests__/blockValidator";

const IssuesSchema = Schema.Array(
  Schema.Struct({
    path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
    message: Schema.String,
  }),
);

const treeValidatorIssues = (tree: unknown) =>
  Effect.map(blockTreeIssues(tree), (issues) =>
    issues === "valid"
      ? []
      : Either.match(Schema.decodeUnknownEither(IssuesSchema)(issues), {
          onLeft: () => [JSON.stringify(issues)],
          onRight: (decoded) => decoded.map(({ message, path }) => `${path.join(".")}: ${message}`),
        }),
  );

const hostValidator: HostTreeValidator = (trees) => Effect.forEach(trees, treeValidatorIssues);

export const withHostValidator = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provideService(effect, HostCatalog, {
    validator: hostValidator,
  });

export const checkedApp = (app: AnyApp, exportName: "app" | "default" = "app"): CheckedApp => {
  const manifest = Either.try(() => manifestOf(app));

  return {
    entry: "src/app.tsx",
    exportName,
    spec: app["~spec"],
    manifest: Either.getRight(manifest),
    manifestError: Option.map(Either.getLeft(manifest), (error) => String(error)),
  };
};

export const checkInput = (app: AnyApp, sources: ReadonlyArray<SourceFile> = []): CheckInput => ({
  app: checkedApp(app),
  sources,
  devVars: {},
  appId: Option.none(),
});

export const codes = (findings: Findings) => findings.map(({ code }) => code);
