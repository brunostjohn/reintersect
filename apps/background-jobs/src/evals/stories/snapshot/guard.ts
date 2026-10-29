import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Array, Config, Effect, Either, Layer, Option, pipe, Schema } from "effect";

export const SNAPSHOT_LOCAL_HOSTS: ReadonlyArray<string> = ["localhost", "127.0.0.1", "::1"];

export const SNAPSHOT_DATABASE_PROTOCOLS: ReadonlyArray<string> = ["postgres:", "postgresql:"];

const HOST_OVERRIDE_PARAMS: ReadonlyArray<string> = ["host", "hostaddr"];

export const SNAPSHOT_ORGANIZATION_SLUG = "reintersect";

export class StoriesSnapshotRefusedError extends Schema.TaggedError<StoriesSnapshotRefusedError>()(
  "StoriesSnapshotRefusedError",
  { reason: Schema.String, message: Schema.String },
) {}

export interface LocalStackDatabaseOptions {
  readonly databaseUrl: Option.Option<string>;
  readonly stackDatabaseUrl: Option.Option<string>;
}

const parsedUrl = (value: string) =>
  Either.mapLeft(
    Either.try(() => new URL(value)),
    () => "DATABASE_URL isn't a URL",
  );

export const localStackDatabase = ({ databaseUrl, stackDatabaseUrl }: LocalStackDatabaseOptions) =>
  pipe(
    Either.fromOption(
      stackDatabaseUrl,
      () =>
        "STACK_DATABASE_URL is unset, so this isn't running through pnpm stack exec and there is no stack database to trust",
    ),
    Either.flatMap((stack) =>
      Either.map(
        Either.fromOption(databaseUrl, () => "DATABASE_URL is unset"),
        (database) => ({ stack, database }),
      ),
    ),
    Either.filterOrLeft(
      ({ stack, database }) => stack === database,
      () => "DATABASE_URL isn't this stack's local database (STACK_DATABASE_URL)",
    ),
    Either.flatMap(({ database }) => Either.map(parsedUrl(database), (url) => ({ database, url }))),
    Either.filterOrLeft(
      ({ url }) => Array.contains(SNAPSHOT_DATABASE_PROTOCOLS, url.protocol),
      ({ url }) => `DATABASE_URL uses ${url.protocol}, not Postgres`,
    ),
    Either.filterOrLeft(
      ({ url }) => Array.contains(SNAPSHOT_LOCAL_HOSTS, url.hostname.replaceAll(/[[\]]/g, "")),
      ({ url }) => `DATABASE_URL points at ${url.hostname}, not this machine`,
    ),
    Either.filterOrLeft(
      ({ url }) =>
        !Array.some(Array.fromIterable(url.searchParams.keys()), (key) =>
          Array.contains(HOST_OVERRIDE_PARAMS, key.toLowerCase()),
        ),
      () => "DATABASE_URL sets host or hostaddr in its query, which overrides the loopback host",
    ),
    Either.map(({ database }) => database),
  );

export const requireLocalStackDatabase = Effect.gen(function* () {
  const databaseUrl = yield* Config.option(Config.string("DATABASE_URL"));
  const stackDatabaseUrl = yield* Config.option(Config.string("STACK_DATABASE_URL"));

  return yield* Either.match(localStackDatabase({ databaseUrl, stackDatabaseUrl }), {
    onLeft: (reason) =>
      Effect.fail(
        new StoriesSnapshotRefusedError({
          reason,
          message: `stories snapshot refuses to touch this database: ${reason}. Restore the snapshot into this worktree's stack and run the command through pnpm stack exec --.`,
        }),
      ),
    onRight: Effect.succeed,
  });
});

export const SnapshotDatabaseLive = Layer.unwrapEffect(
  Effect.as(requireLocalStackDatabase, PrismaService.Default.pipe(Layer.provide(LivePrismaLayer))),
);

export const loadSnapshotOrganization = Effect.gen(function* () {
  const db = yield* PrismaService;

  const organizations = yield* db.organization.findMany({ select: { id: true, slug: true } });

  return yield* Option.match(
    Array.findFirst(organizations, ({ slug }) => slug === SNAPSHOT_ORGANIZATION_SLUG),
    {
      onNone: () =>
        Effect.fail(
          new StoriesSnapshotRefusedError({
            reason: "noOrganization",
            message: `The stack's database holds no ${SNAPSHOT_ORGANIZATION_SLUG} workspace. Restore it with pnpm stack reset --snapshot <name>.`,
          }),
        ),
      onSome: ({ id }) =>
        Effect.if(organizations.length === 1, {
          onTrue: () => Effect.succeed(id),
          onFalse: () =>
            Effect.fail(
              new StoriesSnapshotRefusedError({
                reason: "otherOrganizations",
                message: `The stack's database holds ${organizations.length} workspaces. Eval data is our own workspace only, so restore the ${SNAPSHOT_ORGANIZATION_SLUG} snapshot on its own.`,
              }),
            ),
        }),
    },
  );
});
