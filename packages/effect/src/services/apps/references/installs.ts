import type {
  LoadReferenceInstallsOptions,
  ReferenceInstall,
  RequireReferenceKindOptions,
} from "./types";
import { ReintersectAppManifestReferenceSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, Schema } from "effect";
import { LIVE_APP_INSTALL_STATUSES } from "#services/apps/registry/installStatus";
import { IntegrationReferenceKindUnknownError } from "./errors";

const ManifestReferencesSchema = Schema.Struct({
  references: Schema.Array(ReintersectAppManifestReferenceSchema),
});

const REFERENCE_INSTALL_SELECT = {
  id: true,
  appId: true,
  kind: true,
  organizationId: true,
  app: {
    select: {
      organizationId: true,
      distribution: true,
      domains: { where: { verifiedAt: { not: null } }, select: { domain: true } },
    },
  },
  version: { select: { manifest: true } },
} as const;

const DEV_INSTALLS_FIRST = Order.mapInput(
  Order.boolean,
  (install: ReferenceInstall) => install.kind === "Workspace",
);

const installScope = (memberId: string | undefined) =>
  Option.match(Option.fromNullable(memberId), {
    onNone: () => [{ kind: "Workspace" as const }],
    onSome: (id) => [{ kind: "Workspace" as const }, { kind: "DevMember" as const, memberId: id }],
  });

export const loadReferenceInstalls = Effect.fn("appReferences.loadInstalls")(function* ({
  organizationId,
  memberId,
  appId,
}: LoadReferenceInstallsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.appInstall.findMany({
    where: {
      organizationId,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      app: { archivedAt: null },
      OR: installScope(memberId),
      ...(appId === undefined ? {} : { appId }),
    },
    select: REFERENCE_INSTALL_SELECT,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return Array.sort(
    Array.filterMap(rows, (row) =>
      Option.map(
        Schema.decodeUnknownOption(ManifestReferencesSchema)(row.version.manifest),
        ({ references }): ReferenceInstall => ({
          installId: row.id,
          appId: row.appId,
          kind: row.kind,
          organizationId: row.organizationId,
          app: { organizationId: row.app.organizationId, distribution: row.app.distribution },
          verifiedDomains: Array.map(row.app.domains, ({ domain }) => domain),
          references,
        }),
      ),
    ),
    DEV_INSTALLS_FIRST,
  );
});

export const requireReferenceKind = Effect.fn("appReferences.requireKind")(function* ({
  organizationId,
  installId,
  appId,
  kind,
}: RequireReferenceKindOptions) {
  const installs = yield* loadReferenceInstalls({ organizationId, appId });

  return yield* Option.match(
    Array.findFirst(
      installs,
      (install) =>
        install.installId === installId &&
        Array.some(install.references, (reference) => reference.kind === kind),
    ),
    {
      onNone: () => Effect.fail(new IntegrationReferenceKindUnknownError({ appId, kind })),
      onSome: Effect.succeed,
    },
  );
});
