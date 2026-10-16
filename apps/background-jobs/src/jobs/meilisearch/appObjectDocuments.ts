import type { Prisma } from "@reintersect/database";
import type {
  AppInstallKind,
  AppSearchObjectVisibility,
} from "@reintersect/database/generatedClient";
import type {
  AppObjectInstallKind,
  AppObjectsIndexDocument,
  AppObjectVisibility,
} from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { LIVE_APP_INSTALL_STATUSES } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const INSTALL_KIND = {
  Workspace: "workspace",
  DevMember: "dev",
} as const satisfies Record<AppInstallKind, AppObjectInstallKind>;

const VISIBILITY = {
  Workspace: "workspace",
  Circles: "circles",
} as const satisfies Record<AppSearchObjectVisibility, AppObjectVisibility>;

export const LIVE_APP_OBJECT_WHERE = {
  install: { status: { in: [...LIVE_APP_INSTALL_STATUSES] }, app: { archivedAt: null } },
} as const satisfies Prisma.AppSearchObjectWhereInput;

const APP_OBJECT_SELECT = {
  id: true,
  kind: true,
  externalId: true,
  title: true,
  url: true,
  subtitle: true,
  body: true,
  visibility: true,
  circleIds: true,
  externalUpdatedAt: true,
  install: { select: { id: true, appId: true, organizationId: true, kind: true, memberId: true } },
} as const satisfies Prisma.AppSearchObjectSelect;

type AppObjectRow = Prisma.AppSearchObjectGetPayload<{ select: typeof APP_OBJECT_SELECT }>;

export const appInstallObjectsFilter = (installIds: ReadonlyArray<string>) =>
  `installId IN [${Array.join(
    Array.map(installIds, (installId) => JSON.stringify(installId)),
    ", ",
  )}]`;

export const buildAppObjectDocument = (row: AppObjectRow): AppObjectsIndexDocument => ({
  id: row.id,
  orgId: row.install.organizationId,
  appId: row.install.appId,
  installId: row.install.id,
  installKind: INSTALL_KIND[row.install.kind],
  devMemberId: row.install.kind === "DevMember" ? row.install.memberId : null,
  kind: row.kind,
  externalId: row.externalId,
  title: row.title,
  subtitle: row.subtitle,
  body: row.body ?? "",
  url: row.url,
  visibility: VISIBILITY[row.visibility],
  circleIds: row.visibility === "Circles" ? row.circleIds : [],
  updatedAt: Math.floor(row.externalUpdatedAt.getTime() / 1000),
});

export const loadAppObjectDocument = Effect.fn("meilisearch.loadAppObjectDocument")(function* (
  objectId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.appSearchObject.findFirst({
    where: { id: objectId, ...LIVE_APP_OBJECT_WHERE },
    select: APP_OBJECT_SELECT,
  });

  return Option.map(Option.fromNullable(row), buildAppObjectDocument);
});

export const loadAppObjectDocumentsPage = Effect.fn("meilisearch.loadAppObjectDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const rows = yield* db.appSearchObject.findMany({
      where: { ...LIVE_APP_OBJECT_WHERE, ...getReindexWhere(cursor) },
      select: APP_OBJECT_SELECT,
      orderBy: { id: "asc" },
      take: REINDEX_PAGE_SIZE,
    });

    return {
      documents: Array.map(rows, buildAppObjectDocument),
      nextCursor: getNextReindexCursor(rows),
      skipped: Array.empty(),
    };
  },
);

export const loadLiveAppObjectDocumentIds = Effect.fn("meilisearch.loadLiveAppObjectDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const rows = yield* db.appSearchObject.findMany({
      where: { id: { in: Array.fromIterable(documentIds) }, ...LIVE_APP_OBJECT_WHERE },
      select: { id: true },
    });

    return Array.map(rows, ({ id }) => id);
  },
);
