import type { Layer } from "effect";
import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { Array, Console, Effect, Option, pipe, Schema } from "effect";

const ORGANIZATION_FLAG = "--org=";

const backfillArguments = Schema.Array(
  Schema.String.pipe(Schema.pattern(/^(--all|--apply|--org=\S+)$/u)),
);

export const organizationSlug = (args: ReadonlyArray<string>) =>
  pipe(
    args,
    Array.findFirst((arg) => arg.startsWith(ORGANIZATION_FLAG)),
    Option.map((arg) => arg.slice(ORGANIZATION_FLAG.length)),
    Option.filter((slug) => slug.length > 0),
  );

export interface BackfillScope {
  readonly apply: boolean;
  readonly slug: Option.Option<string>;
}

interface BackfillOrganization {
  readonly id: string;
  readonly name: string;
}

interface WorkspaceBackfillOptions<E, R> extends BackfillScope {
  readonly enqueue: (organization: BackfillOrganization) => Effect.Effect<unknown, E, R>;
  readonly verb: string;
}

export const enqueueWorkspaceBackfill = <E, R>({
  apply,
  enqueue,
  slug,
  verb,
}: WorkspaceBackfillOptions<E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const organizations = yield* db.organization.findMany({
      where: Option.match(slug, { onNone: () => ({}), onSome: (value) => ({ slug: value }) }),
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
    });

    if (Array.isEmptyReadonlyArray(organizations)) {
      return yield* Console.log("No workspace matched, nothing was queued.");
    }

    yield* Console.log(`Found ${organizations.length} workspace(s) to ${verb}.`);

    if (!apply) {
      return yield* Console.log("Dry run, nothing was queued. Pass --apply to enqueue.");
    }

    yield* Effect.forEach(organizations, enqueue, { discard: true });
  });

export const runBackfillCli = <E, LE, R>(
  usage: string,
  layer: Layer.Layer<R, LE>,
  run: (args: ReadonlyArray<string>) => Effect.Effect<unknown, E, R>,
) =>
  Schema.decodeUnknown(backfillArguments)(process.argv.slice(2)).pipe(
    Effect.matchEffect({ onFailure: () => Console.log(usage), onSuccess: run }),
    Effect.provide(layer),
    Effect.scoped,
    BunRuntime.runMain,
  );
