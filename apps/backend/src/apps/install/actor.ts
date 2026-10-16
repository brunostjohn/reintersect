import type { AppInstallActorOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const ensureAppInstallActor = Effect.fn("apps.install.ensureActor")(function* ({
  installId,
  displayName,
}: AppInstallActorOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("app.install_id", installId);

  const existing = yield* db.actor.findUnique({
    where: { appInstallId: installId },
    select: { id: true, displayName: true },
  });

  if (existing !== null && existing.displayName === displayName) return { id: existing.id };

  return yield* db.actor.upsert({
    where: { appInstallId: installId },
    create: { kind: "app", appInstallId: installId, displayName },
    update: { displayName },
    select: { id: true },
  });
});

export const appInstallActor = Effect.fn("apps.install.actor")(function* (installId: string) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findUniqueOrThrow({
    where: { id: installId },
    select: { app: { select: { name: true } } },
  });

  return yield* ensureAppInstallActor({ installId, displayName: install.app.name });
});
