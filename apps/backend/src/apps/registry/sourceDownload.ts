import { HttpServerResponse } from "@effect/platform";
import {
  AnalyticsService,
  CodeStorage,
  HostedRepositoryLocation,
} from "@reintersect/effect/services";
import { Effect, Option, Stream } from "effect";
import { loadManagedApp } from "./access";
import { sourceRepositoryOf } from "./source";
import { withAppSourceDbErrors } from "./sourceFailures";

const refused = (status: number) => Effect.succeed(HttpServerResponse.empty({ status }));

export const downloadAppSource = Effect.fn("apps.source.download")(
  function* (appId: string) {
    const analytics = yield* AnalyticsService;
    const storage = yield* Effect.serviceOption(CodeStorage);

    const { current, app } = yield* loadManagedApp({ appId, allowArchived: true });
    const source = yield* sourceRepositoryOf(app.id);
    const saved = Option.filter(source, ({ headSha }) => Option.isSome(headSha));
    const archive = Option.all({
      branch: Option.map(saved, ({ defaultBranch }) => defaultBranch),
      codeStorage: storage,
      stored: Option.flatMap(saved, ({ location }) =>
        Option.liftPredicate(location, HostedRepositoryLocation.$is("CodeStorage")),
      ),
    });

    if (Option.isNone(archive)) return HttpServerResponse.empty({ status: 404 });

    const { branch, codeStorage, stored } = archive.value;
    const captureDownload = yield* Effect.once(
      analytics.sessionFromAuth(current).capture("app_source_downloaded", {
        app_id: app.id,
        provider: "code_storage",
      }),
    );

    return yield* codeStorage.archive({ repository: stored.name, ref: branch }).pipe(
      Effect.map((bytes) =>
        HttpServerResponse.stream(
          bytes.pipe(
            Stream.tap(() => captureDownload),
            Stream.tapError((error) =>
              Effect.logWarning("The app source archive stopped", { appId, errorTag: error._tag }),
            ),
          ),
          {
            contentType: "application/gzip",
            headers: {
              "cache-control": "private, no-store",
              "content-disposition": `attachment; filename="${app.slug}-source.tar.gz"`,
            },
          },
        ),
      ),
      Effect.catchTag("CodeStorageNotFoundError", () => refused(404)),
      Effect.catchAll((error) =>
        Effect.logWarning("The app source archive couldn't open", {
          appId,
          errorTag: error._tag,
        }).pipe(Effect.zipRight(refused(502))),
      ),
    );
  },
  withAppSourceDbErrors,
  Effect.catchTags({
    AppsDisabledError: () => refused(404),
    AppNotFoundError: () => refused(404),
    AppArchivedError: () => refused(404),
    UnauthorizedError: () => refused(403),
    DbError: () => refused(502),
  }),
);
