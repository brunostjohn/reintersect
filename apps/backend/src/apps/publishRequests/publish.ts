import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { LoadedPublishRequest } from "./view";
import { Effect, Option } from "effect";
import { checkHostedRelease } from "#apps/deploy/hostedRelease";
import { promoteHostedVersion, stageHostedVersion } from "#apps/registry/hostedPublish";
import { checkAppManifest } from "#apps/registry/manifestSync";
import {
  announceAppVersion,
  announceReleasedVersion,
  commitAppVersion,
  scheduleVersionJobs,
} from "#apps/registry/publish";
import { deployHostedVersion } from "#apps/runtime/deploy";
import { AppPublishFailedError, AppPublishRequestBlockedError } from "./errors";

export interface PublishRequestedVersionOptions {
  readonly request: LoadedPublishRequest;
  readonly manifest: ReintersectAppManifest;
  readonly approver: { readonly memberId: string; readonly userId: string };
}

const appOf = ({ app }: LoadedPublishRequest) => ({
  id: app.id,
  slug: app.slug,
  organizationId: app.organizationId,
  hosting: app.hosting,
  ownerMemberId: app.ownerMemberId,
});

const bundleOf = ({ version }: LoadedPublishRequest) =>
  Option.all({
    sha: Option.fromNullable(version.bundleSha),
    compatDate: Option.fromNullable(version.compatDate),
  });

export const checkRequestedRelease = Effect.fn("apps.publishRequests.checkRelease")(function* ({
  request,
  manifest,
}: Omit<PublishRequestedVersionOptions, "approver">) {
  const app = appOf(request);
  const blocked = (reason: "env-missing" | "manifest-invalid", message: string) =>
    Effect.fail(new AppPublishRequestBlockedError({ requestId: request.id, reason, message }));

  if (app.hosting === "Hosted" && Option.isNone(bundleOf(request))) {
    return yield* blocked("manifest-invalid", "The preview has no bundle to publish.");
  }

  yield* Effect.if(app.hosting === "Hosted", {
    onTrue: () => checkHostedRelease({ app, manifest, target: "production" }),
    onFalse: () => checkAppManifest({ app, manifest, target: "production", bundled: false }),
  }).pipe(
    Effect.catchTags({
      ReintersectAppManifestInvalidError: ({ reason, message }) =>
        blocked(reason === "env-missing" ? "env-missing" : "manifest-invalid", message),
      ReintersectAppPatternInvalidError: ({ message }) => blocked("manifest-invalid", message),
      ReintersectApiServiceUnavailableError: () =>
        Effect.fail(new AppPublishFailedError({ requestId: request.id })),
    }),
  );
});

export const publishRequestedVersion = Effect.fn("apps.publishRequests.publish")(function* ({
  request,
  manifest,
  approver,
}: PublishRequestedVersionOptions) {
  const app = appOf(request);
  const author = { kind: "agentBuilder" as const, ...approver };

  return yield* Option.match(
    Option.filter(bundleOf(request), () => app.hosting === "Hosted"),
    {
      onNone: () =>
        commitAppVersion({ app, manifest, target: "production", author }).pipe(
          Effect.tap((publication) =>
            announceAppVersion({ app, manifest, author, target: "production", publication }),
          ),
          Effect.map(({ version }) => version),
        ),
      onSome: (bundle) =>
        Effect.gen(function* () {
          const staged = yield* stageHostedVersion({ app, manifest, author, bundle });

          yield* deployHostedVersion(staged.id, "agent_builder");

          const publication = yield* promoteHostedVersion({ app, manifest, staged });

          yield* scheduleVersionJobs(publication);
          yield* announceReleasedVersion({
            app,
            manifest,
            author,
            target: "production",
            publication,
          });

          return publication.version;
        }),
    },
  );
});
