import { createHash } from "node:crypto";
import { HttpApiBuilder } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError, UnauthorizedError } from "#errors/index";
import { AuthMiddlewareLive, CurrentSessionAndUser } from "#middleware/index";
import { BetterAuth } from "#services/index";

export const PushTokenApiLive = HttpApiBuilder.group(Api, "PushTokens", (handlers) =>
  handlers
    .handle(
      "registerPushToken",
      Effect.fn("pushTokens.register")(function* ({ payload }) {
        const db = yield* PrismaService;
        const auth = yield* BetterAuth;
        const { user } = yield* CurrentSessionAndUser;

        const { session } = yield* auth.session.get(undefined, true);
        if (!session || session.userId !== user.id) {
          return yield* new UnauthorizedError({ message: "Session expired" });
        }

        const deviceName = Option.getOrNull(payload.deviceName);
        const now = yield* Clock.currentTimeMillis;
        const sessionTokenHash = createHash("sha256").update(session.token).digest("hex");

        const token = yield* db.userPushToken
          .upsert({
            where: { expoPushToken: payload.expoPushToken },
            create: {
              deviceName,
              expoPushToken: payload.expoPushToken,
              sessionTokenHash,
              platform: payload.platform,
              userId: user.id,
            },
            update: {
              deviceName,
              lastRegisteredAt: new Date(now),
              platform: payload.platform,
              sessionTokenHash,
              userId: user.id,
            },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to register push token" })));

        yield* Effect.annotateCurrentSpan({ platform: payload.platform, userId: user.id });

        return { id: token.id };
      }),
    )
    .handle(
      "unregisterPushToken",
      Effect.fn("pushTokens.unregister")(function* ({ payload }) {
        const db = yield* PrismaService;
        const { user } = yield* CurrentSessionAndUser;

        const { count } = yield* db.userPushToken
          .deleteMany({
            where: { expoPushToken: payload.expoPushToken, userId: user.id },
          })
          .pipe(Effect.mapError(() => new DbError({ message: "Failed to unregister push token" })));

        yield* Effect.annotateCurrentSpan({ removedCount: count, userId: user.id });

        return { removed: count > 0 };
      }),
    ),
).pipe(Layer.provide(AuthMiddlewareLive));
