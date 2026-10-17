import type { CliClient } from "./client";
import { FileSystem } from "@effect/platform";
import {
  REINTERSECT_APP_RECONSENT_NOTE,
  type ReintersectAppManifest,
  ReintersectAppManifestSchema,
  ReintersectAppVersionSchema,
} from "@reintersect/api/apps";
import { Effect, Option, Schema } from "effect";
import { CliOutput } from "#cli/ui/output";
import { readAppIcon, uploadAppIcon } from "./appIcon";
import { DEFAULT_EXPORT_HINT, inspectApp, usesDefaultExport } from "./appModule";
import { deploySession } from "./appTarget";
import { runtimeRootFor } from "./auth";
import { buildBundle, READ_APP_TASK } from "./build";
import { manifestInvalidFailure, toRequestFailure, withRequestFailures } from "./client";
import { REINTERSECT_COMPATIBILITY_DATE, WORKERD_BUNDLE_FILE } from "./constants";
import { ensureDevApp } from "./devSession";
import { makeDevStateStore } from "./devState";
import { CliRequestFailedError } from "./errors";
import { resolveProject } from "./project";

export interface DeployOptions {
  readonly preview: boolean;
  readonly app: Option.Option<string>;
  readonly entry: Option.Option<string>;
}

interface ReleaseOptions {
  readonly client: CliClient;
  readonly appId: string;
  readonly manifest: ReintersectAppManifest;
  readonly target: "preview" | "production";
}

const BUNDLE_CONTENT_TYPE = "application/javascript+module";

const RERUN_HINT = "Run reintersect deploy again. Deploying the same build twice is safe.";

const ICON_TASK = {
  id: "icon",
  label: "Upload the app icon",
  running: "Uploading the app icon",
  done: "Uploaded the app icon",
};

const uploadHostedVersion = Effect.fn("cli.deploy.upload")(function* (
  { client, appId, manifest, target }: ReleaseOptions,
  outfile: string,
) {
  const fs = yield* FileSystem.FileSystem;

  const bundle = yield* fs.readFile(outfile).pipe(Effect.orDie);
  const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(manifest).pipe(Effect.orDie);
  const payload = new FormData();

  payload.set(
    "bundle",
    new Blob([Uint8Array.from(bundle)], { type: BUNDLE_CONTENT_TYPE }),
    WORKERD_BUNDLE_FILE,
  );
  payload.set("manifest", JSON.stringify(encoded));
  payload.set("compatDate", REINTERSECT_COMPATIBILITY_DATE);
  payload.set("target", target);

  return yield* client.versions.upload({ path: { appId }, payload });
});

export const deploy = Effect.fn("cli.deploy")(function* (options: DeployOptions) {
  const output = yield* CliOutput;

  const project = yield* resolveProject(options.entry);
  const { appId: requestedAppId, auth, connection, client } = yield* deploySession(options);
  const runtimeRoot = yield* runtimeRootFor(auth.baseUrl);
  const state = yield* makeDevStateStore(project);
  const target = options.preview ? "preview" : "production";
  const devAppTasks = Option.match(requestedAppId, {
    onNone: () => [
      {
        id: "devApp",
        label: "Sync your dev app",
        running: "Syncing your dev app",
        done: "Synced your dev app",
      },
    ],
    onSome: () => [],
  });
  const { app, version } = yield* output.tasks(
    {
      title: `Deploying to ${target}`,
      tasks: [
        READ_APP_TASK,
        ...devAppTasks,
        ICON_TASK,
        {
          id: "bundle",
          label: "Bundle for Reintersect hosting",
          running: "Bundling for Reintersect hosting",
          done: "Bundled for Reintersect hosting",
        },
        {
          id: "release",
          label: "Publish the version",
          running: "Publishing the version",
          done: "Published",
        },
      ],
    },
    (tasks) =>
      Effect.gen(function* () {
        const inspected = yield* tasks.run(
          "inspect",
          inspectApp({ project, directory: project.devDirectory, runtimeRoot }).pipe(
            Effect.flatMap((read) =>
              Effect.map(
                Effect.transposeMapOption(read.iconFile, (file) => readAppIcon(project, file)),
                (icon) => ({ ...read, icon }),
              ),
            ),
          ),
          ({ manifest }) => `${manifest.name} (${manifest.slug})`,
        );
        const appId = yield* Option.match(requestedAppId, {
          onSome: Effect.succeed,
          onNone: () =>
            tasks
              .run(
                "devApp",
                ensureDevApp({ client, connection, manifest: inspected.manifest, state }),
                ({ synced }) => synced.slug,
              )
              .pipe(Effect.map(({ synced }) => synced.appId)),
        });
        const released = yield* Option.match(inspected.icon, {
          onNone: () =>
            tasks.skip("icon", "no icon set in code").pipe(Effect.as(inspected.manifest)),
          onSome: (icon) =>
            tasks
              .run(
                "icon",
                uploadAppIcon({ client, appId, icon }).pipe(
                  withRequestFailures(connection),
                  toRequestFailure,
                ),
                () => icon.file,
              )
              .pipe(Effect.map((assetId) => ({ ...inspected.manifest, icon: assetId }))),
        });
        const release = { client, appId, manifest: released, target } as const;
        const outfile = yield* Effect.if(inspected.manifest.hosting === "reintersect", {
          onTrue: () => tasks.run("bundle", buildBundle(project, "workerd")).pipe(Effect.asSome),
          onFalse: () =>
            tasks
              .skip("bundle", "self-hosted apps ship their own code")
              .pipe(Effect.as(Option.none<string>())),
        });
        const published = yield* tasks
          .run(
            "release",
            Option.match(outfile, {
              onNone: () =>
                client.manifests.sync({ path: { appId }, payload: { manifest: released, target } }),
              onSome: (file) => uploadHostedVersion(release, file),
            }),
            ({ number }) => `version ${number}`,
          )
          .pipe(
            Effect.catchTags({
              ReintersectAppManifestInvalidError: manifestInvalidFailure,
              ReintersectApiServiceUnavailableError: (error) =>
                Effect.fail(
                  new CliRequestFailedError({
                    tag: error._tag,
                    detail: `${error.message} ${RERUN_HINT}`,
                  }),
                ),
            }),
            withRequestFailures(connection),
            toRequestFailure,
          );

        return { app: inspected, version: published };
      }),
  );

  const encoded = yield* Schema.encode(ReintersectAppVersionSchema)(version).pipe(Effect.orDie);

  yield* Effect.when(output.message(DEFAULT_EXPORT_HINT, "info"), () => usesDefaultExport(app));
  yield* output.report({
    title: `Deployed version ${version.number} of ${app.manifest.name} to ${target}.`,
    fields: [
      { label: "Version id", value: version.id },
      ...Option.match(Option.fromNullable(version.playgroundUrl), {
        onNone: () => [],
        onSome: (url) => [{ label: "Playground", value: url }],
      }),
    ],
    notes: version.reconsentRequired ? [REINTERSECT_APP_RECONSENT_NOTE] : [],
    json: { version: encoded },
  });
});
