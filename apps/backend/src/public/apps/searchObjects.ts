import type {
  ReintersectAppInstallPrincipal,
  ReintersectAppSearchObjectPathSchema,
  ReintersectAppUpsertSearchObjectPayloadSchema,
} from "@reintersect/api/apps";
import type { Prisma } from "@reintersect/database";
import type { AppSearchObjectVisibility } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { scheduleAppObjectSync } from "#meilisearchSync";
import { requireReachableCircles, requireSearchableKind } from "./knowledgeTargets";
import { requireAppScope } from "./scopes";

type UpsertPayload = typeof ReintersectAppUpsertSearchObjectPayloadSchema.Type;

const SEARCH_WRITE_SCOPE = "search:write";

const STORED_SELECT = {
  id: true,
  kind: true,
  externalId: true,
  title: true,
  url: true,
  subtitle: true,
  visibility: true,
  circleIds: true,
  externalUpdatedAt: true,
} as const satisfies Prisma.AppSearchObjectSelect;

type StoredObject = Prisma.AppSearchObjectGetPayload<{ select: typeof STORED_SELECT }>;

interface ObjectKey {
  readonly installId: string;
  readonly kind: string;
  readonly externalId: string;
}

interface WriteSearchObjectOptions {
  readonly key: ObjectKey;
  readonly payload: UpsertPayload;
  readonly visibility: AppSearchObjectVisibility;
  readonly circleIds: ReadonlyArray<string>;
}

const writeSearchObject = Effect.fn("appSearchObjects.write")(function* ({
  key,
  payload,
  visibility,
  circleIds,
}: WriteSearchObjectOptions) {
  const db = yield* PrismaService;

  const data = {
    title: payload.title,
    url: payload.url,
    subtitle: payload.subtitle ?? null,
    body: payload.body ?? null,
    visibility,
    circleIds: [...circleIds],
    externalUpdatedAt: payload.updatedAt,
  };
  const updateIfNewer = db.appSearchObject
    .updateMany({ where: { ...key, externalUpdatedAt: { lte: payload.updatedAt } }, data })
    .pipe(Effect.map(({ count }) => count > 0));
  const createIfAbsent = db.appSearchObject
    .createMany({ data: [{ ...key, ...data }], skipDuplicates: true })
    .pipe(Effect.map(({ count }) => count > 0));
  const applied = yield* updateIfNewer.pipe(
    Effect.flatMap((updated) => (updated ? Effect.succeed(true) : createIfAbsent)),
    Effect.flatMap((written) => (written ? Effect.succeed(true) : updateIfNewer)),
  );
  const stored = yield* db.appSearchObject.findUniqueOrThrow({
    where: { installId_kind_externalId: key },
    select: STORED_SELECT,
  });

  return { applied, stored };
});

const toSearchObject = (stored: StoredObject, applied: boolean) => ({
  kind: stored.kind,
  externalId: stored.externalId,
  title: stored.title,
  url: stored.url,
  subtitle: stored.subtitle,
  updatedAt: stored.externalUpdatedAt,
  visibility:
    stored.visibility === "Workspace" ? ("workspace" as const) : { circleIds: stored.circleIds },
  applied,
});

export interface UpsertAppSearchObjectOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: UpsertPayload;
}

export const upsertAppSearchObject = Effect.fn("appSearchObjects.upsert")(function* ({
  principal,
  payload,
}: UpsertAppSearchObjectOptions) {
  yield* requireAppScope(principal, SEARCH_WRITE_SCOPE);
  yield* requireSearchableKind({ installId: principal.installId, kind: payload.kind });

  const circleIds =
    payload.visibility === "workspace"
      ? []
      : yield* requireReachableCircles({
          installId: principal.installId,
          workspaceId: principal.workspaceId,
          circleIds: payload.visibility.circleIds,
          path: ["visibility", "circleIds"],
        });
  const { applied, stored } = yield* writeSearchObject({
    key: { installId: principal.installId, kind: payload.kind, externalId: payload.externalId },
    payload,
    visibility: payload.visibility === "workspace" ? "Workspace" : "Circles",
    circleIds,
  });

  yield* scheduleAppObjectSync(stored.id).pipe(Effect.when(() => applied));

  return toSearchObject(stored, applied);
});

export interface RemoveAppSearchObjectOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly path: typeof ReintersectAppSearchObjectPathSchema.Type;
}

export const removeAppSearchObject = Effect.fn("appSearchObjects.remove")(function* ({
  principal,
  path,
}: RemoveAppSearchObjectOptions) {
  const db = yield* PrismaService;

  yield* requireAppScope(principal, SEARCH_WRITE_SCOPE);

  const key = { installId: principal.installId, kind: path.kind, externalId: path.externalId };
  const stored = yield* db.appSearchObject
    .findUnique({ where: { installId_kind_externalId: key }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(stored, {
    onNone: () => Effect.void,
    onSome: ({ id }) =>
      db.appSearchObject
        .deleteMany({ where: { id } })
        .pipe(Effect.zipRight(scheduleAppObjectSync(id))),
  });
});
