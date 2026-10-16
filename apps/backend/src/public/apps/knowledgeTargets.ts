import {
  ReintersectAppCircleNotFoundError,
  ReintersectAppManifestReferenceSchema,
  ReintersectAppMemberNotFoundError,
  ReintersectAppReferenceKindNotSearchableError,
  ReintersectAppReferenceKindUnknownError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  type AppReachCircle,
  type AppReachInstall,
  appReachesCircle,
  loadAppCircleReach,
  loadAppReachInstall,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { reintersectApiErrorFields } from "#public/errors";

const CIRCLE_REACH_CONCURRENCY = 4;

const ManifestReferencesSchema = Schema.Struct({
  references: Schema.Array(ReintersectAppManifestReferenceSchema),
});

const loadInstallReferences = Effect.fn("appKnowledge.loadInstallReferences")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findUniqueOrThrow({
    where: { id: installId },
    select: { version: { select: { manifest: true } } },
  });

  return Option.match(
    Schema.decodeUnknownOption(ManifestReferencesSchema)(install.version.manifest),
    {
      onNone: () => [],
      onSome: ({ references }) => references,
    },
  );
});

export interface RequireSearchableKindOptions {
  readonly installId: string;
  readonly kind: string;
}

export const requireSearchableKind = Effect.fn("appKnowledge.requireSearchableKind")(function* ({
  installId,
  kind,
}: RequireSearchableKindOptions) {
  const references = yield* loadInstallReferences(installId);
  const declared = Array.findFirst(references, (reference) => reference.kind === kind);

  if (Option.isNone(declared)) {
    return yield* new ReintersectAppReferenceKindUnknownError({
      ...reintersectApiErrorFields(`This app does not declare the reference kind "${kind}".`, [
        "kind",
      ]),
      kind,
    });
  }
  if (!declared.value.searchable) {
    return yield* new ReintersectAppReferenceKindNotSearchableError({
      ...reintersectApiErrorFields(`The reference kind "${kind}" is not marked searchable.`, [
        "kind",
      ]),
      kind,
    });
  }
});

const reachedBy = (install: Option.Option<AppReachInstall>) => (circle: AppReachCircle) =>
  Option.match(install, {
    onNone: () => Effect.succeed(false),
    onSome: (reacher) =>
      Effect.map(loadAppCircleReach(circle.id, [reacher]), (reach) =>
        appReachesCircle(circle, reach)(reacher),
      ),
  });

export interface RequireReachableCirclesOptions {
  readonly installId: string;
  readonly workspaceId: string;
  readonly circleIds: ReadonlyArray<string>;
  readonly path: ReadonlyArray<string>;
}

export const requireReachableCircles = Effect.fn("appKnowledge.requireReachableCircles")(
  function* ({ installId, workspaceId, circleIds, path }: RequireReachableCirclesOptions) {
    const db = yield* PrismaService;

    const requested = Array.dedupe(circleIds);
    const install = yield* loadAppReachInstall(installId);
    const found = yield* db.team.findMany({
      where: { id: { in: requested }, orgId: workspaceId },
      select: { id: true, visibility: true, external: true },
    });
    const reachable = yield* Effect.filter(found, reachedBy(install), {
      concurrency: CIRCLE_REACH_CONCURRENCY,
    });
    const reachableIds = HashSet.fromIterable(Array.map(reachable, ({ id }) => id));
    const missing = Array.filter(requested, (id) => !HashSet.has(reachableIds, id));

    if (Array.isNonEmptyReadonlyArray(missing)) {
      return yield* new ReintersectAppCircleNotFoundError({
        ...reintersectApiErrorFields(
          "The circle does not exist or this app cannot reach it.",
          path,
        ),
        circleIds: missing,
      });
    }

    return requested;
  },
);

export interface RequireWorkspaceMemberOptions {
  readonly workspaceId: string;
  readonly memberId: string;
  readonly path: ReadonlyArray<string>;
}

export const requireWorkspaceMember = Effect.fn("appKnowledge.requireWorkspaceMember")(function* ({
  workspaceId,
  memberId,
  path,
}: RequireWorkspaceMemberOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: { id: memberId, organizationId: workspaceId, deactivated: false },
    select: { id: true },
  });

  if (member === null) {
    return yield* new ReintersectAppMemberNotFoundError({
      ...reintersectApiErrorFields("No active member with this ID exists in the workspace.", path),
      memberId,
    });
  }
});
