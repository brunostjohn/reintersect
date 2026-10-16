import type { EnqueueAppLifecycleOptions } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { enqueueAppLifecycleDelivery, manifestSubscribesTo } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const enqueueSubscribedLifecycleDelivery = Effect.fn("appEvents.enqueueSubscribedLifecycle")(
  function* (options: EnqueueAppLifecycleOptions) {
    const db = yield* PrismaService;

    const install = yield* db.appInstall.findUnique({
      where: { id: options.installId },
      select: { version: { select: { manifest: true } } },
    });
    const subscribed = Option.exists(Option.fromNullable(install), ({ version }) =>
      manifestSubscribesTo(version.manifest, options.event.type),
    );

    yield* enqueueAppLifecycleDelivery(options).pipe(Effect.when(() => subscribed));
  },
);
