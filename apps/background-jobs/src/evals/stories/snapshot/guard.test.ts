import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Either, Exit, Layer, Option } from "effect";
import {
  loadSnapshotOrganization,
  localStackDatabase,
  requireLocalStackDatabase,
  SNAPSHOT_ORGANIZATION_SLUG,
} from "#evals/stories/snapshot/guard";

const STACK_URL = "postgresql://postgres:postgres@127.0.0.1:55432/postgres";

const guarded = (databaseUrl: string | null, stackDatabaseUrl: string | null) =>
  localStackDatabase({
    databaseUrl: Option.fromNullable(databaseUrl),
    stackDatabaseUrl: Option.fromNullable(stackDatabaseUrl),
  });

describe("localStackDatabase", () => {
  it("accepts the stack's own loopback database", () => {
    expect(guarded(STACK_URL, STACK_URL)).toEqual(Either.right(STACK_URL));
  });

  it("refuses when the command doesn't run through pnpm stack exec", () => {
    expect(Either.isLeft(guarded(STACK_URL, null))).toBe(true);
  });

  it("refuses a database that isn't the stack's", () => {
    const remote = "postgresql://app:secret@db.reintersect.internal:5432/prod";

    expect(Either.isLeft(guarded(remote, STACK_URL))).toBe(true);
  });

  it("refuses a remote host even when both variables point at it", () => {
    const remote = "postgresql://app:secret@aws-0-eu-west-2.pooler.supabase.com:6543/postgres";

    expect(guarded(remote, remote)).toEqual(
      Either.left("DATABASE_URL points at aws-0-eu-west-2.pooler.supabase.com, not this machine"),
    );
  });

  it("refuses a URL that isn't Postgres", () => {
    const redis = "redis://127.0.0.1:6379";

    expect(Either.isLeft(guarded(redis, redis))).toBe(true);
  });

  it("accepts the IPv6 loopback", () => {
    const loopback = "postgresql://postgres:postgres@[::1]:55432/postgres";

    expect(guarded(loopback, loopback)).toEqual(Either.right(loopback));
  });

  it("refuses a missing DATABASE_URL", () => {
    expect(Either.isLeft(guarded(null, STACK_URL))).toBe(true);
  });

  it("refuses a loopback URL whose query moves the connection to another host", () => {
    const overridden = `${STACK_URL}?host=db.reintersect.internal`;
    const hostaddr = `${STACK_URL}?sslmode=disable&HostAddr=10.0.0.4`;

    expect(guarded(overridden, overridden)).toEqual(
      Either.left(
        "DATABASE_URL sets host or hostaddr in its query, which overrides the loopback host",
      ),
    );
    expect(Either.isLeft(guarded(hostaddr, hostaddr))).toBe(true);
  });

  it("accepts query options that don't move the host", () => {
    const options = `${STACK_URL}?sslmode=disable&connection_limit=5`;

    expect(guarded(options, options)).toEqual(Either.right(options));
  });
});

interface OrganizationRow {
  readonly id: string;
  readonly slug: string;
}

const organizationsLayer = (organizations: ReadonlyArray<OrganizationRow>) =>
  Layer.succeed(PrismaService, {
    organization: { findMany: () => Effect.succeed(organizations) },
  } as never);

describe("loadSnapshotOrganization", () => {
  it.effect("refuses a database with no workspace", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        loadSnapshotOrganization.pipe(Effect.provide(organizationsLayer([]))),
      );

      expect(error).toMatchObject({
        _tag: "StoriesSnapshotRefusedError",
        reason: "noOrganization",
      });
    }),
  );

  it.effect("refuses a database whose only workspace isn't ours", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        loadSnapshotOrganization.pipe(
          Effect.provide(organizationsLayer([{ id: "org-acme", slug: "acme" }])),
        ),
      );

      expect(error).toMatchObject({
        _tag: "StoriesSnapshotRefusedError",
        reason: "noOrganization",
      });
    }),
  );

  it.effect("refuses our workspace next to another one", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        loadSnapshotOrganization.pipe(
          Effect.provide(
            organizationsLayer([
              { id: "org-ours", slug: SNAPSHOT_ORGANIZATION_SLUG },
              { id: "org-acme", slug: "acme" },
            ]),
          ),
        ),
      );

      expect(error).toMatchObject({
        _tag: "StoriesSnapshotRefusedError",
        reason: "otherOrganizations",
      });
    }),
  );

  it.effect("returns our workspace when it is the only one", () =>
    Effect.gen(function* () {
      const id = yield* loadSnapshotOrganization.pipe(
        Effect.provide(organizationsLayer([{ id: "org-ours", slug: SNAPSHOT_ORGANIZATION_SLUG }])),
      );

      expect(id).toBe("org-ours");
    }),
  );
});

describe("requireLocalStackDatabase", () => {
  it.effect("fails with a typed refusal when the URLs differ", () =>
    Effect.gen(function* () {
      const exit = yield* requireLocalStackDatabase.pipe(
        Effect.withConfigProvider(
          ConfigProvider.fromMap(
            new Map([
              ["DATABASE_URL", "postgresql://app@10.0.0.4:5432/prod"],
              ["STACK_DATABASE_URL", STACK_URL],
            ]),
          ),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("returns the URL inside a stack", () =>
    Effect.gen(function* () {
      const url = yield* requireLocalStackDatabase.pipe(
        Effect.withConfigProvider(
          ConfigProvider.fromMap(
            new Map([
              ["DATABASE_URL", STACK_URL],
              ["STACK_DATABASE_URL", STACK_URL],
            ]),
          ),
        ),
      );

      expect(url).toBe(STACK_URL);
    }),
  );
});
