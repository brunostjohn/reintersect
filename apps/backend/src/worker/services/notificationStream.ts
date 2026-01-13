import { Effect } from "effect";
import { RedisClientService } from "@/services";

export class NotificationStream extends Effect.Service<NotificationStream>()(
  "@reintersect/worker/notificationStream",
  {
    dependencies: [RedisClientService.Default],
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;

      return {};
    }),
  }
) {}
