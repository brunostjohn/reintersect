import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";

export const holdAppDevSessionLiveness = Effect.fn("apps.devRelay.liveness")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const connectedAt = new Date(yield* Clock.currentTimeMillis);
  const context = { installId };
  const attributes = { "app.install_id": installId };

  const stamp = db.appInstall
    .updateMany({
      where: {
        id: installId,
        OR: [{ devSessionConnectedAt: null }, { devSessionConnectedAt: { not: connectedAt } }],
      },
      data: { devSessionConnectedAt: connectedAt },
    })
    .pipe(logAndIgnoreFailure({ label: "Could not mark the dev session live", context }));

  yield* Effect.annotateCurrentSpan("app.install_id", installId);
  yield* Effect.acquireRelease(stamp, () =>
    db.appInstall
      .updateMany({
        where: { id: installId, devSessionConnectedAt: connectedAt },
        data: { devSessionConnectedAt: null },
      })
      .pipe(
        logAndIgnoreFailure({ label: "Could not clear the dev session", context }),
        Effect.withSpan("apps.devRelay.liveness.release", { attributes }),
      ),
  );

  return {
    reassert: stamp.pipe(Effect.withSpan("apps.devRelay.liveness.reassert", { attributes })),
  };
});
